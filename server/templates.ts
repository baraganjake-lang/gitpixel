export interface TemplateFile {
  path: string;
  language: string;
  content: string;
}

export const REPO_TEMPLATES: Record<string, { label: string; language: string; files: TemplateFile[] }> = {
  web: {
    label: 'HTML / CSS / JS Sandbox',
    language: 'JavaScript',
    files: [
      {
        path: 'index.html',
        language: 'html',
        content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Interactive Canvas</title>
  <link rel="stylesheet" href="styles.css" />
</head>
<body>
  <main class="container">
    <header class="header">
      <h1>Interactive Sandbox</h1>
      <p id="status">Ready to run</p>
    </header>
    <div class="controls">
      <button id="incrementBtn" type="button">Step Counter</button>
      <span id="counter" class="metric">0</span>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      },
      {
        path: 'styles.css',
        language: 'css',
        content: `* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  background: #0d1117;
  color: #e6edf3;
  display: grid;
  place-items: center;
  min-height: 100vh;
  padding: 24px;
}

.container {
  width: 100%;
  max-width: 480px;
  background: #161b22;
  border: 1px solid #30363d;
  border-radius: 6px;
  padding: 24px;
}

.header h1 {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 6px;
}

.header p {
  font-size: 13px;
  color: #8b949e;
  margin-bottom: 20px;
}

.controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 16px;
  border-top: 1px solid #30363d;
}

button {
  background: #238636;
  color: #ffffff;
  border: 1px solid rgba(240, 246, 252, 0.1);
  border-radius: 6px;
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

button:hover {
  background: #2ea043;
}

.metric {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 20px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
`,
      },
      {
        path: 'app.js',
        language: 'javascript',
        content: `const btn = document.getElementById('incrementBtn');
const counterEl = document.getElementById('counter');
const statusEl = document.getElementById('status');

let count = 0;

btn?.addEventListener('click', () => {
  count += 1;
  if (counterEl) counterEl.textContent = String(count);
  if (statusEl) statusEl.textContent = \`Updated at \${new Date().toLocaleTimeString()}\`;
  console.log('Counter incremented:', count);
});

console.log('Sandbox initialized.');
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: `# New Web Project\n\nEdit \`index.html\`, \`styles.css\`, and \`app.js\` to see live updates in the preview pane.\n`,
      },
    ],
  },
  typescript: {
    label: 'TypeScript Module',
    language: 'TypeScript',
    files: [
      {
        path: 'src/index.ts',
        language: 'typescript',
        content: `export interface TaskNode {
  id: string;
  label: string;
  durationMs: number;
}

export function summarizePipeline(tasks: TaskNode[]): { count: number; totalMs: number } {
  const totalMs = tasks.reduce((acc, item) => acc + item.durationMs, 0);
  return { count: tasks.length, totalMs };
}

const sample: TaskNode[] = [
  { id: 't-1', label: 'parse-ast', durationMs: 14 },
  { id: 't-2', label: 'typecheck', durationMs: 48 },
  { id: 't-3', label: 'emit-bundle', durationMs: 22 },
];

console.log('Pipeline summary:', summarizePipeline(sample));
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: `# TypeScript Project\n\nModular TypeScript workspace.\n`,
      },
    ],
  },
  python: {
    label: 'Python Script',
    language: 'Python',
    files: [
      {
        path: 'main.py',
        language: 'python',
        content: `from dataclasses import dataclass
from typing import List


@dataclass
class MetricPoint:
    timestamp: str
    latency_ms: float


def moving_average(points: List[MetricPoint], window: int = 3) -> List[float]:
    if window <= 0:
        raise ValueError("Window must be positive")
    values = [p.latency_ms for p in points]
    return [
        round(sum(values[i : i + window]) / len(values[i : i + window]), 2)
        for i in range(len(values))
    ]


if __name__ == "__main__":
    sample = [
        MetricPoint("10:00", 12.4),
        MetricPoint("10:01", 15.1),
        MetricPoint("10:02", 11.8),
        MetricPoint("10:03", 14.0),
    ]
    print("Moving averages:", moving_average(sample))
`,
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: `# Python Workspace\n\nClean Python 3 data processing template.\n`,
      },
    ],
  },
  lua: {
    label: 'Lua Module',
    language: 'Lua',
    files: [
      {
        path: 'main.lua',
        language: 'lua',
        content: `local Vector2 = {}
Vector2.__index = Vector2

function Vector2.new(x, y)
  return setmetatable({ x = x or 0, y = y or 0 }, Vector2)
end

function Vector2:length()
  return math.sqrt(self.x * self.x + self.y * self.y)
end

function Vector2:__add(other)
  return Vector2.new(self.x + other.x, self.y + other.y)
end

local a = Vector2.new(3, 4)
local b = Vector2.new(1, 2)
local c = a + b
print(string.format("Vector sum: (%.1f, %.1f), length: %.2f", c.x, c.y, c:length()))
`,
      },
    ],
  },
  cpp: {
    label: 'C++ Console App',
    language: 'C++',
    files: [
      {
        path: 'main.cpp',
        language: 'cpp',
        content: `#include <iostream>
#include <vector>
#include <numeric>

int main() {
    std::vector<int> values = {4, 8, 15, 16, 23, 42};
    int sum = std::accumulate(values.begin(), values.end(), 0);
    std::cout << "Count: " << values.size() << ", Sum: " << sum << std::endl;
    return 0;
}
`,
      },
    ],
  },
  java: {
    label: 'Java Class',
    language: 'Java',
    files: [
      {
        path: 'Main.java',
        language: 'java',
        content: `import java.util.List;

public class Main {
    public static void main(String[] args) {
        List<String> modules = List.of("auth", "storage", "scheduler");
        modules.forEach(mod -> System.out.println("Loaded module: " + mod));
    }
}
`,
      },
    ],
  },
  csharp: {
    label: 'C# Console',
    language: 'C#',
    files: [
      {
        path: 'Program.cs',
        language: 'csharp',
        content: `using System;
using System.Linq;

namespace App
{
    public static class Program
    {
        public static void Main(string[] args)
        {
            var items = new[] { 10, 20, 30, 40 };
            Console.WriteLine($"Average: {items.Average()}");
        }
    }
}
`,
      },
    ],
  },
  php: {
    label: 'PHP Script',
    language: 'PHP',
    files: [
      {
        path: 'index.php',
        language: 'php',
        content: `<?php
declare(strict_types=1);

function formatSlug(string $title): string {
    $lower = strtolower(trim($title));
    return preg_replace('/[^a-z0-9]+/', '-', $lower) ?? '';
}

echo formatSlug("gitpixel Collaborative Workspace") . PHP_EOL;
`,
      },
    ],
  },
  blank: {
    label: 'Blank Repository',
    language: 'Markdown',
    files: [
      {
        path: 'README.md',
        language: 'markdown',
        content: `# New Repository\n\nStart adding files from the file explorer.\n`,
      },
    ],
  },
};

export function inferLanguageFromPath(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'py':
      return 'python';
    case 'lua':
      return 'lua';
    case 'java':
      return 'java';
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
    case 'h':
    case 'c':
      return 'cpp';
    case 'cs':
      return 'csharp';
    case 'php':
      return 'php';
    case 'json':
      return 'json';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'sql':
      return 'sql';
    case 'rs':
      return 'rust';
    case 'xml':
    case 'svg':
      return 'xml';
    case 'yml':
    case 'yaml':
      return 'yaml';
    case 'go':
      return 'go';
    case 'rb':
      return 'ruby';
    case 'sh':
    case 'bash':
      return 'shell';
    default:
      return 'plaintext';
  }
}
