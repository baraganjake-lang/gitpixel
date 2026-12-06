import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, Compartment, StateEffect, StateField, type Extension } from '@codemirror/state';
import {
  EditorView,
  Decoration,
  type DecorationSet,
  WidgetType,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  rectangularSelection,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  defaultHighlightStyle,
  StreamLanguage,
} from '@codemirror/language';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { search, searchKeymap, openSearchPanel } from '@codemirror/search';
import { oneDark } from '@codemirror/theme-one-dark';
import { html } from '@codemirror/lang-html';
import { css } from '@codemirror/lang-css';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { cpp } from '@codemirror/lang-cpp';
import { php } from '@codemirror/lang-php';
import { json } from '@codemirror/lang-json';
import { markdown } from '@codemirror/lang-markdown';
import { sql } from '@codemirror/lang-sql';
import { rust } from '@codemirror/lang-rust';
import { xml } from '@codemirror/lang-xml';
import { yaml } from '@codemirror/lang-yaml';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { csharp } from '@codemirror/legacy-modes/mode/clike';
import { go } from '@codemirror/legacy-modes/mode/go';
import { ruby } from '@codemirror/legacy-modes/mode/ruby';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import type { CollaboratorPresence } from '../types';

export interface CodeMirrorHandle {
  openSearch: () => void;
  focus: () => void;
  getSelectionText: () => string;
}

interface RemoteCursor {
  clientId: string;
  username: string;
  color: string;
  offset: number;
}

class RemoteCursorWidget extends WidgetType {
  constructor(readonly username: string, readonly color: string) {
    super();
  }

  eq(other: RemoteCursorWidget): boolean {
    return other.username === this.username && other.color === this.color;
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span');
    span.className = 'cm-remote-cursor';
    span.style.setProperty('--cursor-color', this.color);

    const label = document.createElement('span');
    label.className = 'cm-remote-cursor-label';
    label.textContent = `@${this.username}`;
    span.appendChild(label);
    return span;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

const setRemoteCursorsEffect = StateEffect.define<RemoteCursor[]>();

const remoteCursorsField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decorations, tr) {
    let next = decorations.map(tr.changes);
    for (const effect of tr.effects) {
      if (effect.is(setRemoteCursorsEffect)) {
        const docLen = tr.state.doc.length;
        const widgets = effect.value
          .map((c) => {
            const pos = Math.max(0, Math.min(c.offset, docLen));
            return Decoration.widget({
              widget: new RemoteCursorWidget(c.username, c.color),
              side: 1,
            }).range(pos);
          })
          .sort((a, b) => a.from - b.from);
        next = Decoration.set(widgets);
      }
    }
    return next;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function getLanguageExtension(lang: string): Extension {
  switch (lang.toLowerCase()) {
    case 'html':
      return html();
    case 'css':
      return css();
    case 'javascript':
      return javascript({ jsx: true });
    case 'typescript':
      return javascript({ typescript: true, jsx: true });
    case 'python':
      return python();
    case 'java':
      return java();
    case 'cpp':
      return cpp();
    case 'php':
      return php();
    case 'json':
      return json();
    case 'markdown':
      return markdown();
    case 'sql':
      return sql();
    case 'rust':
      return rust();
    case 'xml':
      return xml();
    case 'yaml':
      return yaml();
    case 'lua':
      return StreamLanguage.define(lua);
    case 'csharp':
      return StreamLanguage.define(csharp);
    case 'go':
      return StreamLanguage.define(go);
    case 'ruby':
      return StreamLanguage.define(ruby);
    case 'shell':
      return StreamLanguage.define(shell);
    default:
      return [];
  }
}

const lightEditorTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#ffffff',
      color: '#1f2328',
      height: '100%',
      fontSize: '13px',
    },
    '.cm-content': {
      fontFamily: 'var(--font-mono)',
      padding: '10px 0',
      caretColor: '#0969da',
    },
    '.cm-gutters': {
      backgroundColor: '#f6f8fa',
      color: '#656d76',
      borderRight: '1px solid #d0d7de',
      fontFamily: 'var(--font-mono)',
      fontSize: '12px',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(208, 215, 222, 0.25)',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(208, 215, 222, 0.4)',
    },
    '.cm-scroller': {
      overflow: 'auto',
    },
  },
  { dark: false }
);

const darkEditorChrome = EditorView.theme(
  {
    '&': {
      backgroundColor: '#131417',
      color: '#e6edf3',
      height: '100%',
      fontSize: '13px',
    },
    '.cm-content': {
      fontFamily: 'var(--font-mono)',
      padding: '10px 0',
    },
    '.cm-gutters': {
      backgroundColor: '#131417',
      color: '#6e7681',
      borderRight: '1px solid #23262f',
      fontFamily: 'var(--font-mono)',
      fontSize: '12px',
    },
    '.cm-scroller': {
      overflow: 'auto',
    },
  },
  { dark: true }
);

interface CodeMirrorPaneProps {
  value: string;
  language: string;
  theme: 'light' | 'dark';
  readOnly?: boolean;
  remoteCursors: CollaboratorPresence[];
  onChange: (nextValue: string) => void;
  onCursorChange?: (cursor: { line: number; col: number; offset: number; selectionEnd?: number }) => void;
  onSelectionChange?: (selected: string) => void;
  onSaveShortcut?: () => void;
  onFormatShortcut?: () => void;
}

export const CodeMirrorPane = React.forwardRef<CodeMirrorHandle, CodeMirrorPaneProps>(
  (
    {
      value,
      language,
      theme,
      readOnly = false,
      remoteCursors,
      onChange,
      onCursorChange,
      onSelectionChange,
      onSaveShortcut,
      onFormatShortcut,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const langCompRef = useRef(new Compartment());
    const themeCompRef = useRef(new Compartment());
    const readOnlyCompRef = useRef(new Compartment());
    const isApplyingExternalRef = useRef(false);

    const callbacksRef = useRef({
      onChange,
      onCursorChange,
      onSelectionChange,
      onSaveShortcut,
      onFormatShortcut,
    });
    callbacksRef.current = {
      onChange,
      onCursorChange,
      onSelectionChange,
      onSaveShortcut,
      onFormatShortcut,
    };

    useImperativeHandle(ref, () => ({
      openSearch: () => {
        if (viewRef.current) {
          openSearchPanel(viewRef.current);
          viewRef.current.focus();
        }
      },
      focus: () => {
        viewRef.current?.focus();
      },
      getSelectionText: () => {
        const view = viewRef.current;
        if (!view) return '';
        const { from, to } = view.state.selection.main;
        return from === to ? '' : view.state.sliceDoc(from, to);
      },
    }));

    useEffect(() => {
      if (!containerRef.current) return;

      const customShortcuts = keymap.of([
        {
          key: 'Mod-s',
          run: () => {
            callbacksRef.current.onSaveShortcut?.();
            return true;
          },
        },
        {
          key: 'Shift-Alt-f',
          run: () => {
            callbacksRef.current.onFormatShortcut?.();
            return true;
          },
        },
      ]);

      const state = EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          history(),
          foldGutter(),
          drawSelection(),
          rectangularSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          highlightActiveLine(),
          search({ top: true }),
          remoteCursorsField,
          customShortcuts,
          keymap.of([
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
            indentWithTab,
          ]),
          langCompRef.current.of(getLanguageExtension(language)),
          themeCompRef.current.of(
            theme === 'dark'
              ? [oneDark, darkEditorChrome]
              : [syntaxHighlighting(defaultHighlightStyle, { fallback: true }), lightEditorTheme]
          ),
          readOnlyCompRef.current.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !isApplyingExternalRef.current) {
              callbacksRef.current.onChange(update.state.doc.toString());
            }
            if (update.selectionSet || update.docChanged) {
              const sel = update.state.selection.main;
              const lineObj = update.state.doc.lineAt(sel.head);
              const line = lineObj.number;
              const col = sel.head - lineObj.from + 1;
              callbacksRef.current.onCursorChange?.({
                line,
                col,
                offset: sel.head,
                selectionEnd: sel.from !== sel.to ? sel.to : undefined,
              });
              const selectedText =
                sel.from !== sel.to ? update.state.sliceDoc(sel.from, sel.to) : '';
              callbacksRef.current.onSelectionChange?.(selectedText);
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: containerRef.current,
      });

      viewRef.current = view;

      return () => {
        view.destroy();
        viewRef.current = null;
      };
    }, []);

    // Sync external value changes (switching tabs, remote WebSocket edits, format button)
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const currentDoc = view.state.doc.toString();
      if (currentDoc !== value) {
        isApplyingExternalRef.current = true;
        const prevAnchor = Math.min(view.state.selection.main.anchor, value.length);
        view.dispatch({
          changes: { from: 0, to: currentDoc.length, insert: value },
          selection: { anchor: prevAnchor },
        });
        isApplyingExternalRef.current = false;
      }
    }, [value]);

    // Sync language
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: langCompRef.current.reconfigure(getLanguageExtension(language)),
      });
    }, [language]);

    // Sync theme
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeCompRef.current.reconfigure(
          theme === 'dark'
            ? [oneDark, darkEditorChrome]
            : [syntaxHighlighting(defaultHighlightStyle, { fallback: true }), lightEditorTheme]
        ),
      });
    }, [theme]);

    // Sync readOnly
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: readOnlyCompRef.current.reconfigure(EditorState.readOnly.of(readOnly)),
      });
    }, [readOnly]);

    // Sync remote cursors
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const cursors: RemoteCursor[] = remoteCursors
        .filter((c) => c.cursor !== null)
        .map((c) => ({
          clientId: c.clientId,
          username: c.username,
          color: c.color,
          offset: c.cursor!.offset,
        }));
      view.dispatch({
        effects: setRemoteCursorsEffect.of(cursors),
      });
    }, [remoteCursors]);

    return <div ref={containerRef} className="h-full w-full overflow-hidden" />;
  }
);

CodeMirrorPane.displayName = 'CodeMirrorPane';
