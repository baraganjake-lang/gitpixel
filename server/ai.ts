import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { Request, Response } from 'express';

export interface AiModelOption {
  id: string;
  label: string;
  description: string;
  sdkModel: string;
  thinkingLevel?: ThinkingLevel;
}

export const AI_MODELS: AiModelOption[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Balanced speed and coding accuracy',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.HIGH,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    description: 'Ultra-fast responses for quick edits and explanations',
    sdkModel: 'gemini-3.1-flash-lite',
    thinkingLevel: ThinkingLevel.MINIMAL,
  },
  {
    id: 'gemini-4-hydrogen-fast',
    label: 'Gemini 4 Hydrogen (Low Latency)',
    description: 'Minimal reasoning overhead for instant code completion',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.LOW,
  },
  {
    id: 'gemini-4-hydrogen-deep',
    label: 'Gemini 4 Hydrogen (Deep Reasoning)',
    description: 'Extended reasoning for debugging and architecture',
    sdkModel: 'gemini-4-hydrogen',
    thinkingLevel: ThinkingLevel.XHIGH,
  },
];

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

interface ProjectFileContext {
  path: string;
  language: string;
  content: string;
}

export async function handleAiChatStream(req: Request, res: Response): Promise<void> {
  const {
    modelId = 'gemini-4-hydrogen',
    message,
    history = [],
    repoName,
    branch,
    activeFilePath,
    selectedSnippet,
    consoleLogs = [],
    files = [],
  } = req.body as {
    modelId?: string;
    message?: string;
    history?: ChatHistoryItem[];
    repoName?: string;
    branch?: string;
    activeFilePath?: string;
    selectedSnippet?: string;
    consoleLogs?: string[];
    files?: ProjectFileContext[];
  };

  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  const selectedModel = AI_MODELS.find((m) => m.id === modelId) || AI_MODELS[0];

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const writeEvent = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const ai = getAiClient();

    // Build concise project file context (prioritizing active file, capping total chars)
    const sortedFiles = [...files].sort((a, b) => {
      if (a.path === activeFilePath) return -1;
      if (b.path === activeFilePath) return 1;
      return a.path.localeCompare(b.path);
    });

    let charBudget = 24000;
    const contextBlocks: string[] = [];
    for (const file of sortedFiles) {
      if (charBudget <= 0) break;
      const snippet = file.content.slice(0, Math.min(file.content.length, 6000));
      charBudget -= snippet.length;
      const marker = file.path === activeFilePath ? ' (ACTIVE FILE)' : '';
      contextBlocks.push(`### File: ${file.path}${marker} [${file.language}]\n\`\`\`${file.language}\n${snippet}\n\`\`\``);
    }

    const consoleSection =
      consoleLogs.length > 0
        ? `\n\n### Recent Preview Console Output / Errors:\n${consoleLogs.slice(-15).join('\n')}`
        : '';

    const snippetSection = selectedSnippet
      ? `\n\n### User Selected Snippet (${activeFilePath || 'editor'}):\n\`\`\`\n${selectedSnippet}\n\`\`\``
      : '';

    const systemInstruction = `You are "AI", an expert software engineering assistant embedded directly inside the gitpixel collaborative code editor.
You are currently inspecting repository "${repoName || 'workspace'}" on branch "${branch || 'main'}".
Your role: write clean production code, fix bugs, explain code clearly, generate scripts, debug projects, and refactor existing code.
Rules:
1. Be concise, practical, and developer-focused. Never use emojis or filler praise.
2. Reference exact file paths and symbol names from the user's repository when relevant.
3. When providing updated or new code for a file, include a fenced code block with the language tag and optionally a comment or heading indicating the target file path so the developer can apply it directly.
4. If console errors are present, diagnose the root cause directly.

Current Repository Files:
${contextBlocks.join('\n\n')}${snippetSection}${consoleSection}`;

    const recentHistory = history
      .slice(-10)
      .map((item) => `${item.role === 'user' ? 'Developer' : 'AI'}: ${item.content}`)
      .join('\n\n');

    const fullPrompt = recentHistory
      ? `Previous conversation:\n${recentHistory}\n\nCurrent Developer Request:\n${message.trim()}`
      : message.trim();

    const stream = await ai.models.generateContentStream({
      model: selectedModel.sdkModel,
      contents: fullPrompt,
      config: {
        systemInstruction,
        ...(selectedModel.thinkingLevel
          ? { thinkingConfig: { thinkingLevel: selectedModel.thinkingLevel } }
          : {}),
      },
    });

    for await (const chunk of stream) {
      const text = chunk.text;
      if (text) {
        writeEvent('chunk', { text });
      }
    }

    writeEvent('done', { modelId: selectedModel.id });
    res.end();
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : 'Failed to generate AI response.';
    writeEvent('error', { error: errMsg });
    res.end();
  }
}
