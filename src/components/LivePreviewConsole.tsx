import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Info,
  Maximize2,
  Minimize2,
  RotateCw,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { RepoFile } from '../types';

export interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: string;
}

interface ConsoleDrawerProps {
  consoleEntries: ConsoleEntry[];
  consoleOpen: boolean;
  onToggleConsole: () => void;
  onClearConsole: () => void;
  onAskAiDebug: (errorText: string) => void;
  onEvaluateExpression?: (expr: string) => void;
  heightClass?: string;
}

export const ConsoleDrawer: React.FC<ConsoleDrawerProps> = ({
  consoleEntries,
  consoleOpen,
  onToggleConsole,
  onClearConsole,
  onAskAiDebug,
  onEvaluateExpression,
  heightClass = 'h-48',
}) => {
  const [filter, setFilter] = useState<'all' | 'error' | 'warn' | 'log'>('all');
  const [evalInput, setEvalInput] = useState('');
  const listEndRef = useRef<HTMLDivElement>(null);

  const errorCount = useMemo(
    () => consoleEntries.filter((e) => e.level === 'error').length,
    [consoleEntries]
  );
  const warnCount = useMemo(
    () => consoleEntries.filter((e) => e.level === 'warn').length,
    [consoleEntries]
  );

  const visibleEntries = useMemo(() => {
    if (filter === 'all') return consoleEntries;
    if (filter === 'log') return consoleEntries.filter((e) => e.level === 'log' || e.level === 'info');
    return consoleEntries.filter((e) => e.level === filter);
  }, [consoleEntries, filter]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [visibleEntries.length]);

  const handleEvalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = evalInput.trim();
    if (!trimmed || !onEvaluateExpression) return;
    onEvaluateExpression(trimmed);
    setEvalInput('');
  };

  if (!consoleOpen) return null;

  return (
    <div
      className={`${heightClass} border-t border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] flex flex-col shrink-0`}
    >
      <div className="h-7 px-3 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f1f3f6] dark:bg-[#1e1f26] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-mono font-medium text-[#5c6370] dark:text-[#9b9ea8]">
            <Terminal className="w-3 h-3" />
            <span>Console</span>
          </div>

          <div className="flex items-center gap-1 text-[10px] font-mono">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                filter === 'all'
                  ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5] font-semibold'
                  : 'text-[#5c6370] dark:text-[#9b9ea8]'
              }`}
            >
              All ({consoleEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('error')}
              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                filter === 'error'
                  ? 'bg-[#ffebe9] dark:bg-[#f85149]/20 text-[#cf222e] dark:text-[#ff7b72] font-semibold'
                  : errorCount > 0
                    ? 'text-[#cf222e] dark:text-[#ff7b72]'
                    : 'text-[#5c6370] dark:text-[#9b9ea8]'
              }`}
            >
              Errors ({errorCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('warn')}
              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                filter === 'warn'
                  ? 'bg-[#fff8c5] dark:bg-[#bb8009]/20 text-[#9a6700] dark:text-[#e3b341] font-semibold'
                  : 'text-[#5c6370] dark:text-[#9b9ea8]'
              }`}
            >
              Warnings ({warnCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('log')}
              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                filter === 'log'
                  ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#f0f2f5] font-semibold'
                  : 'text-[#5c6370] dark:text-[#9b9ea8]'
              }`}
            >
              Logs
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onClearConsole}
            className="text-[11px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            onClick={onToggleConsole}
            aria-label="Collapse console"
            className="text-[#5c6370] dark:text-[#9b9ea8] cursor-pointer"
          >
            {consoleOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 font-mono text-[11px] space-y-1">
        {visibleEntries.length === 0 ? (
          <p className="text-[#5c6370] dark:text-[#9b9ea8] px-1">
            {consoleEntries.length === 0
              ? 'Console ready. Runtime logs, uncaught errors, and warnings appear here.'
              : 'No console entries match this filter.'}
          </p>
        ) : (
          visibleEntries.map((entry) => (
            <div
              key={entry.id}
              className={`px-2 py-1 rounded flex items-start justify-between gap-2 ${
                entry.level === 'error'
                  ? 'bg-[#ffebe9] dark:bg-[#f85149]/15 text-[#cf222e] dark:text-[#ff7b72]'
                  : entry.level === 'warn'
                    ? 'bg-[#fff8c5] dark:bg-[#bb8009]/15 text-[#9a6700] dark:text-[#e3b341]'
                    : 'text-[#181a1f] dark:text-[#e1e4ea]'
              }`}
            >
              <div className="flex items-start gap-1.5 min-w-0">
                {entry.level === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                ) : entry.level === 'warn' ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                ) : (
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 opacity-60" />
                )}
                <span className="break-all whitespace-pre-wrap">{entry.message}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {entry.level === 'error' && (
                  <button
                    type="button"
                    onClick={() => onAskAiDebug(entry.message)}
                    className="px-1.5 py-0.5 rounded-[2px] border border-current/40 text-[10px] font-mono opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    Ask AI
                  </button>
                )}
                <span className="text-[10px] opacity-60 tabular-nums">{entry.timestamp}</span>
              </div>
            </div>
          ))
        )}
        <div ref={listEndRef} />
      </div>

      {onEvaluateExpression && (
        <form
          onSubmit={handleEvalSubmit}
          className="h-7 px-2.5 border-t border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#18191e] flex items-center gap-1.5 shrink-0"
        >
          <span className="text-[11px] font-mono text-[#0969da] dark:text-[#0ebeff] font-bold">
            &gt;
          </span>
          <input
            type="text"
            value={evalInput}
            onChange={(e) => setEvalInput(e.target.value)}
            placeholder="Evaluate JS in preview context..."
            className="flex-1 bg-transparent text-[11px] font-mono text-[#181a1f] dark:text-[#f0f2f5] focus:outline-none"
          />
        </form>
      )}
    </div>
  );
};

interface LivePreviewConsoleProps {
  files: RepoFile[];
  activeFile: RepoFile | null;
  consoleEntries: ConsoleEntry[];
  consoleOpen: boolean;
  onToggleConsole: () => void;
  onAddConsoleEntry: (entry: ConsoleEntry) => void;
  onClearConsole: () => void;
  onAskAiDebug: (errorText: string) => void;
}

function buildPreviewSrcDoc(
  files: RepoFile[],
  activeFile: RepoFile | null,
  previewPath: string,
  runToken: string
): string {
  const fileMap = new Map(files.map((f) => [f.path.replace(/^(\.\/|\/)+/, ''), f]));

  const bridgeScript = `
<script>
(function() {
  const TOKEN = ${JSON.stringify(runToken)};
  function serializeArg(arg) {
    if (arg instanceof Error) return arg.stack || arg.message;
    if (typeof arg === 'object' && arg !== null) {
      try { return JSON.stringify(arg, null, 2); } catch (e) { return String(arg); }
    }
    return String(arg);
  }
  function emit(level, args) {
    try {
      window.parent.postMessage({
        __gitpixelConsole: true,
        token: TOKEN,
        level: level,
        message: Array.from(args).map(serializeArg).join(' ')
      }, '*');
    } catch (e) {}
  }
  ['log', 'warn', 'error', 'info'].forEach(function(lvl) {
    const orig = console[lvl];
    console[lvl] = function() {
      emit(lvl, arguments);
      if (orig) orig.apply(console, arguments);
    };
  });
  console.debug = function() { emit('info', arguments); };
  console.table = function(data) { emit('log', [data]); };
  console.assert = function(cond) {
    if (!cond) {
      var rest = Array.prototype.slice.call(arguments, 1);
      emit('error', ['Assertion failed:'].concat(rest.length ? rest : ['false']));
    }
  };
  console.clear = function() {
    try {
      window.parent.postMessage({ __gitpixelConsoleClear: true, token: TOKEN }, '*');
    } catch (e) {}
  };
  window.addEventListener('error', function(e) {
    var detail = e.message || 'Runtime error';
    if (e.lineno) detail += ' (line ' + e.lineno + (e.colno ? ':' + e.colno : '') + ')';
    if (e.error && e.error.stack && !detail.includes('\\n')) {
      detail += '\\n' + String(e.error.stack).split('\\n').slice(0, 4).join('\\n');
    }
    emit('error', [detail]);
  });
  window.addEventListener('unhandledrejection', function(e) {
    emit('error', ['Unhandled Promise Rejection: ' + serializeArg(e.reason)]);
  });
  window.addEventListener('message', function(ev) {
    var msg = ev.data;
    if (!msg || msg.__gitpixelEval !== true || msg.token !== TOKEN) return;
    try {
      var result = (0, eval)(msg.code);
      emit('log', ['> ' + msg.code + '\\n' + serializeArg(result)]);
    } catch (err) {
      emit('error', [err]);
    }
  });
})();
</script>`;

  const cleanTarget = previewPath.replace(/^\/+/, '');
  const htmlFile =
    (cleanTarget ? fileMap.get(cleanTarget) : null) ||
    (activeFile?.language === 'html' ? activeFile : null) ||
    files.find((f) => f.path.toLowerCase() === 'index.html') ||
    files.find((f) => f.language === 'html');

  if (htmlFile) {
    let htmlContent = htmlFile.content;

    htmlContent = htmlContent.replace(
      /<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,
      (match, href: string) => {
        if (/^https?:\/\//i.test(href)) return match;
        const cleanHref = href.replace(/^(\.\/|\/)+/, '');
        const cssFile = fileMap.get(cleanHref);
        if (!cssFile) return match;
        return `<style>\n${cssFile.content}\n</style>`;
      }
    );

    htmlContent = htmlContent.replace(
      /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi,
      (match, src: string) => {
        if (/^https?:\/\//i.test(src)) return match;
        const cleanSrc = src.replace(/^(\.\/|\/)+/, '');
        const jsFile = fileMap.get(cleanSrc);
        if (!jsFile) return match;
        return `<script>\n${jsFile.content}\n</script>`;
      }
    );

    if (/<head[^>]*>/i.test(htmlContent)) {
      htmlContent = htmlContent.replace(/<head[^>]*>/i, (m) => `${m}\n${bridgeScript}`);
    } else {
      htmlContent = `${bridgeScript}\n${htmlContent}`;
    }
    return htmlContent;
  }

  if (activeFile && (activeFile.language === 'javascript' || activeFile.language === 'typescript')) {
    const strippedTs =
      activeFile.language === 'typescript'
        ? activeFile.content
            .replace(/^\s*import\s+.*?;?\s*$/gm, '')
            .replace(/\bexport\s+(interface|type)\s+[^{]+\{[\s\S]*?\}/g, '')
            .replace(/\bexport\s+/g, '')
            .replace(/:\s*[A-Za-z0-9_<>\[\]|&\s]+(?=[=;,)])/g, '')
        : activeFile.content;

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  ${bridgeScript}
  <style>
    body { margin: 0; padding: 20px; font-family: ui-monospace, monospace; background: #ffffff; color: #181a1f; font-size: 12px; }
    .note { border: 1px solid #cfd5de; border-radius: 4px; padding: 12px 14px; background: #f8f9fb; }
  </style>
</head>
<body>
  <div class="note">Executed <strong>${activeFile.path}</strong>. Check Console below for output.</div>
  <script>
    try {
      ${strippedTs}
    } catch (err) {
      console.error(err);
    }
  </script>
</body>
</html>`;
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  ${bridgeScript}
  <style>
    body { margin: 0; padding: 24px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #ffffff; color: #5c6370; font-size: 13px; }
    strong { color: #181a1f; }
  </style>
</head>
<body>
  <strong>Preview: /</strong>
  <p style="margin-top:6px;">Add or import an <code>index.html</code>, CSS, or JavaScript file to preview live output here.</p>
</body>
</html>`;
}

export const LivePreviewConsole: React.FC<LivePreviewConsoleProps> = ({
  files,
  activeFile,
  consoleEntries,
  consoleOpen,
  onToggleConsole,
  onAddConsoleEntry,
  onClearConsole,
  onAskAiDebug,
}) => {
  const [previewPath, setPreviewPath] = useState('/');
  const [runCounter, setRunCounter] = useState(1);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const tokenRef = useRef(`run-${Date.now()}`);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [srcDoc, setSrcDoc] = useState(() =>
    buildPreviewSrcDoc(files, activeFile, '/', tokenRef.current)
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      tokenRef.current = `run-${runCounter}-${Date.now()}`;
      setSrcDoc(buildPreviewSrcDoc(files, activeFile, previewPath, tokenRef.current));
    }, 240);
    return () => clearTimeout(timer);
  }, [files, activeFile?.path, previewPath]);

  const handleManualReload = () => {
    const nextRun = runCounter + 1;
    setRunCounter(nextRun);
    tokenRef.current = `run-${nextRun}-${Date.now()}`;
    setSrcDoc(buildPreviewSrcDoc(files, activeFile, previewPath, tokenRef.current));
  };

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object' || data.token !== tokenRef.current) {
        return;
      }
      if (data.__gitpixelConsoleClear === true) {
        onClearConsole();
        return;
      }
      if (data.__gitpixelConsole !== true) return;

      onAddConsoleEntry({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        level: data.level || 'log',
        message: String(data.message ?? ''),
        timestamp: new Date().toLocaleTimeString([], {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      });
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onAddConsoleEntry, onClearConsole]);

  const handleEvaluateExpression = (expr: string) => {
    iframeRef.current?.contentWindow?.postMessage(
      {
        __gitpixelEval: true,
        token: tokenRef.current,
        code: expr,
      },
      '*'
    );
  };

  const errorCount = consoleEntries.filter((e) => e.level === 'error').length;

  return (
    <div
      className={`h-full flex flex-col bg-[#ffffff] dark:bg-[#1e1f26] border-l border-[#cfd5de] dark:border-[#2c303a] ${
        previewExpanded ? 'fixed inset-0 z-50 border-l-0' : ''
      }`}
    >
      {/* Browser-style Preview Header */}
      <div className="h-9 px-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f4f5f7] dark:bg-[#1e1f26] flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setPreviewPath('/')}
          title="Back to root"
          className="p-1 rounded text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled
          className="p-1 rounded text-[#5c6370]/40 dark:text-[#9b9ea8]/40"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleManualReload}
          title="Reload preview"
          className="p-1 rounded text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>

        {/* Address Bar */}
        <div className="flex-1 h-6 px-2.5 rounded bg-[#ffffff] dark:bg-[#e5e7eb] text-[#181a1f] flex items-center gap-1.5 text-xs font-mono border border-[#cfd5de] dark:border-transparent min-w-0">
          <span className="text-[#5c6370] shrink-0">Preview:</span>
          <input
            type="text"
            value={previewPath}
            onChange={(e) => setPreviewPath(e.target.value)}
            className="w-full bg-transparent text-[#181a1f] focus:outline-none text-xs font-mono"
          />
        </div>

        <button
          type="button"
          onClick={onToggleConsole}
          title="Toggle Console"
          className={`h-6 px-2 rounded border text-[11px] font-mono flex items-center gap-1 cursor-pointer ${
            consoleOpen
              ? 'border-[#0ebeff] bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff]'
              : 'border-[#cfd5de] dark:border-[#2c303a] text-[#5c6370] dark:text-[#9b9ea8]'
          }`}
        >
          <Terminal className="w-3 h-3" />
          {consoleEntries.length > 0 && (
            <span className={errorCount > 0 ? 'text-[#cf222e] dark:text-[#ff7b72]' : ''}>
              {consoleEntries.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setPreviewExpanded((e) => !e)}
          title={previewExpanded ? 'Restore preview size' : 'Maximize preview'}
          className="p-1 rounded text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer"
        >
          {previewExpanded ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Preview Canvas */}
      <div className="flex-1 min-h-0 bg-white">
        <iframe
          ref={iframeRef}
          key={runCounter}
          title="Live Preview"
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className="w-full h-full border-0 bg-white"
        />
      </div>

      {/* Interactive Bottom Console Drawer */}
      <ConsoleDrawer
        consoleEntries={consoleEntries}
        consoleOpen={consoleOpen}
        onToggleConsole={onToggleConsole}
        onClearConsole={onClearConsole}
        onAskAiDebug={onAskAiDebug}
        onEvaluateExpression={handleEvaluateExpression}
      />
    </div>
  );
};
