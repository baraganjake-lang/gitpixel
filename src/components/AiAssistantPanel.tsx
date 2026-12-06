import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Code, Copy, CornerDownLeft, FilePlus2, MessageSquare, Paperclip, Send, Trash2, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AiModelOption, RepoFile } from '../types';
import type { ConsoleEntry } from './LivePreviewConsole';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelLabel?: string;
  snippet?: string;
}

interface AiAssistantPanelProps {
  repoName: string;
  branch: string;
  files: RepoFile[];
  activeFile: RepoFile | null;
  selectedSnippet: string;
  consoleEntries: ConsoleEntry[];
  canWrite: boolean;
  externalPromptTrigger?: { id: number; prompt: string } | null;
  onApplyCodeToFile: (code: string) => void;
  onCreateFileFromAi: (filename: string, code: string) => void;
  onClose: () => void;
}

const FALLBACK_MODELS: AiModelOption[] = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', description: 'Balanced speed and coding accuracy' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite', description: 'Ultra-fast responses' },
  { id: 'gemini-4-hydrogen-fast', label: 'Gemini 4 Hydrogen (Low Latency)', description: 'Instant completion' },
  { id: 'gemini-4-hydrogen-deep', label: 'Gemini 4 Hydrogen (Deep Reasoning)', description: 'Extended debugging' },
];

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  repoName,
  branch,
  files,
  activeFile,
  selectedSnippet,
  consoleEntries,
  canWrite,
  externalPromptTrigger,
  onApplyCodeToFile,
  onCreateFileFromAi,
  onClose,
}) => {
  const [models, setModels] = useState<AiModelOption[]>(FALLBACK_MODELS);
  const [selectedModelId, setSelectedModelId] = useState<string>('gemini-4-hydrogen');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachedSnippet, setAttachedSnippet] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    apiRequest<{ models: AiModelOption[] }>('/api/ai/models')
      .then((res) => {
        if (res.models?.length) setModels(res.models);
      })
      .catch(() => {
        // fallback models already set
      });
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, streaming]);

  useEffect(() => {
    if (externalPromptTrigger?.prompt) {
      sendMessage(externalPromptTrigger.prompt);
    }
  }, [externalPromptTrigger?.id]);

  const currentModel = models.find((m) => m.id === selectedModelId) || models[0];

  const sendMessage = async (overridePrompt?: string) => {
    const text = (overridePrompt ?? input).trim();
    if (!text || streaming) return;

    const snippetToSend = overridePrompt ? '' : attachedSnippet;
    if (!overridePrompt) {
      setInput('');
      setAttachedSnippet('');
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      snippet: snippetToSend || undefined,
    };

    const assistantId = `a-${Date.now()}`;
    const modelLabel = currentModel.label;

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', modelLabel },
    ]);
    setStreaming(true);

    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'GitFrame',
        },
        credentials: 'include',
        body: JSON.stringify({
          modelId: selectedModelId,
          message: text,
          history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          repoName,
          branch,
          activeFilePath: activeFile?.path,
          selectedSnippet: snippetToSend || selectedSnippet || undefined,
          consoleLogs: consoleEntries
            .slice(-10)
            .map((e) => `[${e.level.toUpperCase()}] ${e.message}`),
          files: files.map((f) => ({
            path: f.path,
            language: f.language,
            content: f.content,
          })),
        }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() || '';

        for (const block of blocks) {
          const lines = block.split('\n');
          let eventType = 'message';
          let dataStr = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          try {
            const parsed = JSON.parse(dataStr);
            if (eventType === 'chunk' && parsed.text) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: m.content + parsed.text } : m
                )
              );
            } else if (eventType === 'error' && parsed.error) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: `Error: ${parsed.error}` }
                    : m
                )
              );
            }
          } catch {
            // ignore malformed sse chunk
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI service.';
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantId ? { ...m, content: `Error: ${msg}` } : m))
      );
    } finally {
      setStreaming(false);
    }
  };

  const handleCopy = (id: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const renderMessageContent = (msg: ChatMessage) => {
    const parts = msg.content.split(/(```[\s\S]*?```)/g);
    return (
      <div className="space-y-2 text-xs leading-relaxed text-[#1f2328] dark:text-[#e6edf3]">
        {parts.map((part, idx) => {
          if (part.startsWith('```') && part.endsWith('```')) {
            const firstNewline = part.indexOf('\n');
            const lang = firstNewline > 3 ? part.slice(3, firstNewline).trim() : 'code';
            const code =
              firstNewline !== -1 ? part.slice(firstNewline + 1, -3).trimEnd() : part.slice(3, -3);
            const blockId = `${msg.id}-${idx}`;
            return (
              <div
                key={blockId}
                className="rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] overflow-hidden"
              >
                <div className="px-2.5 py-1 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between gap-2 text-[11px] text-[#656d76] dark:text-[#8b949e]">
                  <span className="font-mono">{lang || 'text'}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopy(blockId, code)}
                      className="hover:text-[#1f2328] dark:hover:text-[#e6edf3] flex items-center gap-1 cursor-pointer"
                    >
                      {copiedId === blockId ? (
                        <Check className="w-3 h-3 text-[#1a7f37] dark:text-[#3fb950]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedId === blockId ? 'Copied' : 'Copy'}</span>
                    </button>
                    {canWrite && activeFile && (
                      <button
                        type="button"
                        onClick={() => onApplyCodeToFile(code)}
                        title={`Replace ${activeFile.path} with this code`}
                        className="text-[#0969da] dark:text-[#58a6ff] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <CornerDownLeft className="w-3 h-3" />
                        <span>Apply</span>
                      </button>
                    )}
                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => {
                          const ext = lang === 'python' ? 'py' : lang === 'typescript' ? 'ts' : lang === 'javascript' ? 'js' : lang || 'txt';
                          onCreateFileFromAi(`snippet-${Date.now().toString().slice(-4)}.${ext}`, code);
                        }}
                        title="Save as new file"
                        className="hover:text-[#1f2328] dark:hover:text-[#e6edf3] flex items-center gap-1 cursor-pointer"
                      >
                        <FilePlus2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
                <pre className="p-2.5 overflow-x-auto font-mono text-[11px] leading-5">
                  <code>{code}</code>
                </pre>
              </div>
            );
          }
          if (!part.trim()) return null;
          return (
            <p key={idx} className="whitespace-pre-wrap break-words">
              {part}
            </p>
          );
        })}
      </div>
    );
  };

  return (
    <aside className="w-80 xl:w-96 shrink-0 h-full border-l border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] flex flex-col">
      <div className="h-9 px-3 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
          <span className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">AI</span>
          {activeFile && (
            <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate max-w-[130px]">
              · {activeFile.path}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setMessages([])}
              title="Clear conversation"
              className="p-1 rounded text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Hide AI panel"
            className="p-1 rounded text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.length === 0 ? (
          <div className="space-y-3 py-2">
            <p className="text-xs text-[#656d76] dark:text-[#8b949e] leading-relaxed">
              Ask AI about <span className="font-mono text-[#1f2328] dark:text-[#e6edf3]">{repoName}</span>. It has context of your open files, current selection, and preview console.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {[
                { label: 'Explain active file', prompt: `Explain what ${activeFile?.path || 'this file'} does and highlight any edge cases.` },
                { label: 'Fix bugs', prompt: `Review ${activeFile?.path || 'the project'} and console output for bugs and provide fixed code.` },
                { label: 'Improve code', prompt: `Refactor and improve ${activeFile?.path || 'the active file'} for clarity and performance.` },
                { label: 'Write script', prompt: `Write a clean utility script or feature extension for this repository.` },
              ].map((action) => (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => sendMessage(action.prompt)}
                  className="px-2.5 py-2 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] hover:border-[#0969da] dark:hover:border-[#58a6ff] text-left text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] transition-colors cursor-pointer"
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-md p-2.5 border ${
                msg.role === 'user'
                  ? 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417]'
                  : 'border-transparent bg-transparent px-0.5'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e]">
                  {msg.role === 'user' ? 'You' : 'AI'}
                </span>
                {msg.modelLabel && (
                  <span className="text-[10px] font-mono text-[#656d76] dark:text-[#8b949e]">
                    {msg.modelLabel}
                  </span>
                )}
              </div>
              {msg.snippet && (
                <div className="mb-1.5 px-2 py-1 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] font-mono text-[10px] text-[#656d76] dark:text-[#8b949e] truncate">
                  Snippet: {msg.snippet.split('\n')[0]}
                </div>
              )}
              {msg.role === 'assistant' && msg.content === '' && streaming ? (
                <p className="text-xs text-[#656d76] dark:text-[#8b949e]">Thinking...</p>
              ) : (
                renderMessageContent(msg)
              )}
            </div>
          ))
        )}
      </div>

      {/* Chat Bar with inline Model Selector */}
      <div className="p-2.5 border-t border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#131417] space-y-2 shrink-0">
        {attachedSnippet && (
          <div className="px-2 py-1 rounded border border-[#0969da]/40 bg-[#ddf4ff]/40 dark:bg-[#1f6feb]/15 flex items-center justify-between gap-2 text-[11px]">
            <span className="font-mono text-[#0969da] dark:text-[#58a6ff] truncate">
              Attached snippet ({attachedSnippet.split('\n').length} lines)
            </span>
            <button
              type="button"
              onClick={() => setAttachedSnippet('')}
              className="text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendMessage();
            }
          }}
          placeholder={`Ask AI about ${activeFile?.path || 'this project'}...`}
          className="w-full p-2 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-xs text-[#1f2328] dark:text-[#e6edf3] resize-none focus:outline-none focus:border-[#0969da] dark:focus:border-[#58a6ff]"
        />

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Inline Model Selector */}
            <div className="relative" ref={modelMenuRef}>
              <button
                type="button"
                onClick={() => setModelMenuOpen((o) => !o)}
                title="Switch AI model"
                className="h-7 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] hover:bg-[#eaeef2] dark:hover:bg-[#21262d] text-[11px] font-medium text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1 max-w-[165px] cursor-pointer"
              >
                <Code className="w-3 h-3 text-[#0969da] dark:text-[#58a6ff] shrink-0" />
                <span className="truncate">{currentModel.label}</span>
                <ChevronDown className="w-3 h-3 text-[#656d76] dark:text-[#8b949e] shrink-0" />
              </button>

              {modelMenuOpen && (
                <div className="absolute bottom-8 left-0 w-64 rounded-md border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] shadow-xl py-1 z-50">
                  <div className="px-2.5 py-1.5 border-b border-[#cfd5de] dark:border-[#2c303a] text-[10px] font-semibold text-[#656d76] dark:text-[#8b949e]">
                    Select AI model
                  </div>
                  {models.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedModelId(m.id);
                        setModelMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 text-left hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] flex items-start justify-between gap-2 cursor-pointer ${
                        m.id === selectedModelId ? 'bg-[#ddf4ff]/40 dark:bg-[#1f6feb]/15' : ''
                      }`}
                    >
                      <div>
                        <p className="text-xs font-medium text-[#1f2328] dark:text-[#e6edf3]">
                          {m.label}
                        </p>
                        <p className="text-[10px] text-[#656d76] dark:text-[#8b949e]">
                          {m.description}
                        </p>
                      </div>
                      {m.id === selectedModelId && (
                        <Check className="w-3.5 h-3.5 text-[#0969da] dark:text-[#58a6ff] shrink-0 mt-0.5" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedSnippet && (
              <button
                type="button"
                onClick={() => setAttachedSnippet(selectedSnippet)}
                title="Attach currently selected code snippet"
                className="h-7 px-2 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] text-[11px] text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Paperclip className="w-3 h-3" />
                <span>Snippet</span>
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={streaming || !input.trim()}
            onClick={() => sendMessage()}
            className="h-7 px-3 rounded bg-[#0969da] dark:bg-[#1f6feb] hover:bg-[#0860ca] dark:hover:bg-[#388bfd] disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Send className="w-3 h-3" />
            <span>Send</span>
          </button>
        </div>
      </div>
    </aside>
  );
};
