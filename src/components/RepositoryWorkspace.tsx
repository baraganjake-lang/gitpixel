import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Code2,
  Columns2,
  Download,
  Eye,
  FileCode2,
  FilePlus,
  Folder,
  FolderArchive,
  FolderOpen,
  FolderPlus,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitPullRequest,
  Globe,
  History,
  Layers,
  Lock,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  Terminal,
  Trash2,
  Upload,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import { apiRequest } from '../lib/api';
import {
  exportBundledHtml,
  exportProjectAsZip,
  exportSingleFile,
  parseImportedFiles,
} from '../lib/fileTransfer';
import { formatCode } from '../lib/formatter';
import {
  sendChatMessageToFirestore,
  subscribeRepoChatMessages,
  syncCommitToFirestore,
  syncRepoFileToFirestore,
  syncRepositoryToFirestore,
  type FirestoreChatMsg,
} from '../lib/firestoreSync';
import type {
  CollaboratorPresence,
  CommitRecord,
  RepoBranch,
  RepoChatMessage,
  RepoCollaborator,
  RepoFile,
  RepoPermissions,
  RepoSummary,
  User,
} from '../types';
import { AiAssistantPanel } from './AiAssistantPanel';
import { CodeMirrorPane, type CodeMirrorHandle } from './CodeMirrorPane';
import { CollabChatPanel } from './CollabChatPanel';
import { ConsoleDrawer, LivePreviewConsole, type ConsoleEntry } from './LivePreviewConsole';
import { RepoGitTabs } from './RepoGitTabs';
import { getFileBadge, RepoOverview } from './RepoOverview';

interface RepositoryWorkspaceProps {
  owner: string;
  repoName: string;
  currentUser: User | null;
  firebaseUser: FirebaseUser | null;
  theme: 'light' | 'dark';
  onSetTheme: (theme: 'light' | 'dark') => void;
  onOpenSettings: () => void;
  onConnectGoogle: () => Promise<void>;
  onNavigate: (path: string) => void;
  onRequireAuth: () => void;
}

interface TreeNode {
  name: string;
  path: string;
  isFolder: boolean;
  children: TreeNode[];
  file?: RepoFile;
}

function buildFileTree(files: RepoFile[]): TreeNode[] {
  const root: TreeNode[] = [];
  for (const file of files) {
    const segments = file.path.split('/');
    let level = root;
    let accum = '';
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      accum = accum ? `${accum}/${seg}` : seg;
      const isLast = i === segments.length - 1;
      let existing = level.find((n) => n.name === seg && n.isFolder === !isLast);
      if (!existing) {
        existing = {
          name: seg,
          path: accum,
          isFolder: !isLast,
          children: [],
          file: isLast ? file : undefined,
        };
        level.push(existing);
      }
      level = existing.children;
    }
  }
  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.isFolder) sortNodes(n.children);
    }
    return nodes;
  };
  return sortNodes(root);
}

const EDITOR_LANGUAGES = [
  'html',
  'css',
  'javascript',
  'typescript',
  'python',
  'lua',
  'java',
  'cpp',
  'csharp',
  'php',
  'json',
  'markdown',
  'sql',
  'rust',
  'go',
  'ruby',
  'shell',
  'yaml',
  'xml',
  'plaintext',
];

export const RepositoryWorkspace: React.FC<RepositoryWorkspaceProps> = ({
  owner,
  repoName,
  currentUser,
  firebaseUser,
  theme,
  onSetTheme,
  onOpenSettings,
  onConnectGoogle,
  onNavigate,
  onRequireAuth,
}) => {
  const [repo, setRepo] = useState<RepoSummary | null>(null);
  const [loadError, setLoadError] = useState('');
  const [permissions, setPermissions] = useState<RepoPermissions>({
    isOwner: false,
    collabRole: null,
    canRead: true,
    canWrite: false,
    canAdmin: false,
  });
  const [branches, setBranches] = useState<RepoBranch[]>([]);
  const [collaborators, setCollaborators] = useState<RepoCollaborator[]>([]);
  const [latestCommit, setLatestCommit] = useState<CommitRecord | null>(null);
  const [currentBranch, setCurrentBranch] = useState('main');
  const [repoTab, setRepoTab] = useState<
    'overview' | 'code' | 'commits' | 'pulls' | 'issues' | 'discussions' | 'activity' | 'settings'
  >('overview');

  // Editor state
  const [files, setFiles] = useState<RepoFile[]>([]);
  const [fileSearch, setFileSearch] = useState('');
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [layoutMode, setLayoutMode] = useState<'stacked' | 'split'>('stacked');
  const [collapsedPanes, setCollapsedPanes] = useState<Record<string, boolean>>({});
  const [maximizedPane, setMaximizedPane] = useState<string | null>(null);
  const [splitPath, setSplitPath] = useState<string | null>(null);
  const [showFilesSidebar, setShowFilesSidebar] = useState(true);
  const [showPreview, setShowPreview] = useState(true);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [showAi, setShowAi] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [localChatMessages, setLocalChatMessages] = useState<RepoChatMessage[]>([]);
  const [firestoreChatMessages, setFirestoreChatMessages] = useState<FirestoreChatMsg[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [dirtyPaths, setDirtyPaths] = useState<Record<string, boolean>>({});
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [selectedSnippet, setSelectedSnippet] = useState('');
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [consoleEntries, setConsoleEntries] = useState<ConsoleEntry[]>([]);
  const [aiTrigger, setAiTrigger] = useState<{ id: number; prompt: string } | null>(null);

  // Branch & File modals/inline inputs
  const [newBranchInput, setNewBranchInput] = useState('');
  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [showNewFile, setShowNewFile] = useState(false);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [showCommitBar, setShowCommitBar] = useState(false);

  // Real-time WebSocket Collaboration state
  const [liveCollaborators, setLiveCollaborators] = useState<CollaboratorPresence[]>([]);
  const [selfClientId, setSelfClientId] = useState<string | null>(null);
  const [presenceToast, setPresenceToast] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [importingFiles, setImportingFiles] = useState(false);
  const [importNotice, setImportNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const editorRefs = useRef<Record<string, CodeMirrorHandle | null>>({});
  const wsRef = useRef<WebSocket | null>(null);
  const saveTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const showChatRef = useRef(showChat);
  showChatRef.current = showChat;

  const base = `/api/repos/${owner}/${repoName}`;

  const allowedFirebaseUids = useMemo(() => {
    const set = new Set<string>();
    if (repo?.owner_firebase_uid) set.add(repo.owner_firebase_uid);
    if (Array.isArray(repo?.collaborator_firebase_uids)) {
      for (const u of repo.collaborator_firebase_uids) {
        if (u) set.add(u);
      }
    }
    if (permissions.isOwner && firebaseUser?.uid) {
      set.add(firebaseUser.uid);
    }
    return Array.from(set);
  }, [repo?.owner_firebase_uid, repo?.collaborator_firebase_uids, permissions.isOwner, firebaseUser?.uid]);

  const loadRepoMetadata = useCallback(async () => {
    setLoadError('');
    try {
      const res = await apiRequest<{
        repo: RepoSummary;
        permissions: RepoPermissions;
        branches: RepoBranch[];
        collaborators: RepoCollaborator[];
      }>(base);
      setRepo(res.repo);
      setPermissions(res.permissions);
      setBranches(res.branches);
      setCollaborators(res.collaborators);
      setCurrentBranch((prev) =>
        res.branches.some((b) => b.name === prev) ? prev : res.repo.default_branch
      );
    } catch (err) {
      setRepo(null);
      setLoadError(err instanceof Error ? err.message : 'Repository not found.');
    }
  }, [base]);

  const loadChatHistory = useCallback(async () => {
    try {
      const res = await apiRequest<{ messages: RepoChatMessage[] }>(`${base}/chat`);
      setLocalChatMessages(res.messages);
    } catch {
      // ignore if unauthorized
    }
  }, [base]);

  const loadBranchFiles = useCallback(
    async (branchName: string, canWriteOverride?: boolean) => {
      const canWriteMode = canWriteOverride ?? permissions.canWrite;
      const [filesRes, commitsRes] = await Promise.all([
        apiRequest<{ branch: string; files: RepoFile[] }>(
          `${base}/files?branch=${encodeURIComponent(branchName)}&mode=${canWriteMode ? 'editor' : 'overview'}`
        ),
        apiRequest<{ commits: CommitRecord[] }>(
          `${base}/commits?branch=${encodeURIComponent(branchName)}`
        ),
      ]);
      setFiles(filesRes.files);
      setLatestCommit(commitsRes.commits[0] || null);

      if (filesRes.files.length > 0) {
        const codeFiles = filesRes.files.filter((f) => f.path.toLowerCase() !== 'readme.md');
        const initialTabs = (codeFiles.length > 0 ? codeFiles : filesRes.files)
          .slice(0, 3)
          .map((f) => f.path);

        setActivePath((prev) =>
          prev && filesRes.files.some((f) => f.path === prev) ? prev : initialTabs[0]
        );
        setOpenTabs((prev) => {
          const valid = prev.filter((p) => filesRes.files.some((f) => f.path === p));
          return valid.length > 0 ? valid : initialTabs;
        });
        setSplitPath((prev) =>
          prev && filesRes.files.some((f) => f.path === prev)
            ? prev
            : filesRes.files[1]?.path || filesRes.files[0].path
        );
      } else {
        setActivePath(null);
        setOpenTabs([]);
      }
    },
    [base, permissions.canWrite]
  );

  useEffect(() => {
    loadRepoMetadata();
  }, [loadRepoMetadata, currentUser?.id]);

  useEffect(() => {
    if (repo) {
      loadBranchFiles(currentBranch, permissions.canWrite);
      loadChatHistory();
    }
  }, [repo?.id, permissions.canWrite, currentBranch, loadBranchFiles, loadChatHistory]);

  // Sync repository metadata & subscribe to Firestore persistent chat when Google/Firebase connected
  useEffect(() => {
    if (!repo || !firebaseUser) {
      setFirestoreChatMessages([]);
      return;
    }

    let unsub: (() => void) | null = null;
    let cancelled = false;

    const initFirestoreRepo = async () => {
      await syncRepositoryToFirestore(repo, permissions.isOwner, allowedFirebaseUids);
      if (cancelled) return;
      unsub = subscribeRepoChatMessages({
        repo,
        onMessages: (msgs) => {
          setFirestoreChatMessages(msgs);
        },
      });
    };

    initFirestoreRepo();
    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, [repo?.id, repo?.visibility, permissions.isOwner, firebaseUser?.uid, allowedFirebaseUids]);

  // Real-time WebSocket Connection (only for users with write access to the editor)
  useEffect(() => {
    if (!repo || !permissions.canWrite) {
      setLiveCollaborators([]);
      return;
    }
    let closed = false;
    let retryDelay = 1500;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let hasConnectedOnce = false;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        retryDelay = 1500;
        if (hasConnectedOnce) {
          loadBranchFiles(currentBranch);
          loadChatHistory();
        }
        hasConnectedOnce = true;
        ws.send(
          JSON.stringify({
            type: 'room:join',
            repoId: repo.id,
            branch: currentBranch,
            activeFile: activePath,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'room:state') {
          if (typeof msg.selfClientId === 'string') setSelfClientId(msg.selfClientId);
          if (Array.isArray(msg.collaborators)) {
            setLiveCollaborators(msg.collaborators as CollaboratorPresence[]);
          }
        } else if (msg.type === 'user:joined') {
          if (Array.isArray(msg.collaborators)) {
            setLiveCollaborators(msg.collaborators as CollaboratorPresence[]);
          }
          if (typeof msg.username === 'string') {
            setPresenceToast(`@${msg.username} joined`);
          }
        } else if (msg.type === 'user:left') {
          if (Array.isArray(msg.collaborators)) {
            setLiveCollaborators(msg.collaborators as CollaboratorPresence[]);
          }
          if (typeof msg.username === 'string') {
            setPresenceToast(`@${msg.username} left`);
          }
        } else if (msg.type === 'cursor:update') {
          setLiveCollaborators((prev) =>
            prev.map((c) =>
              c.clientId === msg.clientId
                ? {
                    ...c,
                    activeFile: (msg.path as string) || c.activeFile,
                    cursor: msg.cursor as CollaboratorPresence['cursor'],
                  }
                : c
            )
          );
        } else if (msg.type === 'file:update') {
          const path = String(msg.path || '');
          const content = String(msg.content ?? '');
          setFiles((prev) => prev.map((f) => (f.path === path ? { ...f, content } : f)));
        } else if (msg.type === 'file:created') {
          const path = String(msg.path || '');
          const content = String(msg.content ?? '');
          const language = String(msg.language || 'plaintext');
          setFiles((prev) =>
            prev.some((f) => f.path === path) ? prev : [...prev, { path, content, language }]
          );
        } else if (msg.type === 'file:deleted') {
          const path = String(msg.path || '');
          const isMatch = (p: string) => p === path || p.startsWith(`${path}/`);
          setFiles((prev) => prev.filter((f) => !isMatch(f.path)));
          setOpenTabs((prev) => {
            const next = prev.filter((p) => !isMatch(p));
            setActivePath((cur) => (cur && isMatch(cur) ? next[next.length - 1] || null : cur));
            return next;
          });
          setSplitPath((cur) => (cur && isMatch(cur) ? null : cur));
        } else if (msg.type === 'file:renamed') {
          const oldPath = String(msg.oldPath || '');
          const newPath = String(msg.newPath || '');
          const language = String(msg.language || 'plaintext');
          setFiles((prev) =>
            prev.map((f) => (f.path === oldPath ? { ...f, path: newPath, language } : f))
          );
          setOpenTabs((prev) => prev.map((p) => (p === oldPath ? newPath : p)));
          setActivePath((cur) => (cur === oldPath ? newPath : cur));
          setSplitPath((cur) => (cur === oldPath ? newPath : cur));
        } else if (msg.type === 'files:reload') {
          loadBranchFiles(currentBranch);
        } else if (msg.type === 'chat:message' && msg.message && typeof msg.message === 'object') {
          const chatMsg = msg.message as RepoChatMessage;
          setLocalChatMessages((prev) =>
            prev.some((m) => m.id === chatMsg.id) ? prev : [...prev, chatMsg]
          );
          if (
            !showChatRef.current &&
            (!currentUser || chatMsg.sender_id !== currentUser.id)
          ) {
            setUnreadChatCount((c) => c + 1);
          }
        }
      };

      ws.onclose = () => {
        if (!closed) {
          retryTimer = setTimeout(connect, retryDelay);
          retryDelay = Math.min(5000, retryDelay * 2);
        }
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer) clearTimeout(retryTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [repo?.id, permissions.canWrite, currentBranch, currentUser?.id, loadBranchFiles, loadChatHistory]);

  useEffect(() => {
    if (!presenceToast) return;
    const t = setTimeout(() => setPresenceToast(null), 3200);
    return () => clearTimeout(t);
  }, [presenceToast]);

  useEffect(() => {
    if (!importNotice) return;
    const t = setTimeout(() => setImportNotice(null), 4500);
    return () => clearTimeout(t);
  }, [importNotice]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activePath) || null,
    [files, activePath]
  );

  const splitFile = useMemo(
    () => files.find((f) => f.path === splitPath) || null,
    [files, splitPath]
  );

  const filteredFiles = useMemo(() => {
    if (!fileSearch.trim()) return files;
    const q = fileSearch.trim().toLowerCase();
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, fileSearch]);

  const fileTree = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);

  const persistFile = useCallback(
    async (filePath: string, content: string, recordLog = false, languageOverride?: string) => {
      if (!permissions.canWrite) return;
      setSaveState('saving');
      try {
        const saved = await apiRequest<{ ok: boolean; path: string; language: string }>(
          `${base}/files`,
          {
            method: 'PUT',
            body: JSON.stringify({
              branch: currentBranch,
              path: filePath,
              content,
              language: languageOverride,
              recordLog,
            }),
          }
        );
        setDirtyPaths((prev) => {
          const next = { ...prev };
          delete next[filePath];
          return next;
        });
        if (repo && firebaseUser && currentUser) {
          syncRepoFileToFirestore({
            repo,
            branchName: currentBranch,
            filePath,
            content,
            language: saved.language || languageOverride || 'plaintext',
            username: currentUser.username,
            allowedFirebaseUids,
          });
        }
      } finally {
        setSaveState('saved');
      }
    },
    [base, currentBranch, permissions.canWrite, repo, firebaseUser, currentUser, allowedFirebaseUids]
  );

  const handleSendChatMessage = useCallback(
    async (text: string) => {
      if (!currentUser) {
        onRequireAuth();
        return;
      }
      const res = await apiRequest<{ message: RepoChatMessage }>(`${base}/chat`, {
        method: 'POST',
        body: JSON.stringify({ message: text, branch: currentBranch }),
      });
      setLocalChatMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      if (repo && firebaseUser) {
        await sendChatMessageToFirestore({
          repo,
          branchName: currentBranch,
          sender: currentUser,
          text,
          allowedFirebaseUids,
        });
      }
    },
    [base, currentBranch, currentUser, repo, firebaseUser, allowedFirebaseUids, onRequireAuth]
  );

  const handleFileContentChange = (filePath: string, nextContent: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.path === filePath ? { ...f, content: nextContent } : f))
    );
    if (!permissions.canWrite) return;

    setDirtyPaths((prev) => ({ ...prev, [filePath]: true }));
    setSaveState('saving');

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'file:edit',
          path: filePath,
          content: nextContent,
        })
      );
    }

    if (saveTimersRef.current[filePath]) {
      clearTimeout(saveTimersRef.current[filePath]);
    }
    saveTimersRef.current[filePath] = setTimeout(() => {
      persistFile(filePath, nextContent, false);
    }, 650);
  };

  const handleCursorMove = (
    filePath: string,
    cursor: { line: number; col: number; offset: number; selectionEnd?: number }
  ) => {
    setCursorPos({ line: cursor.line, col: cursor.col });
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'cursor:move',
          path: filePath,
          cursor,
        })
      );
    }
  };

  const openFileTab = (path: string) => {
    setActivePath(path);
    setCollapsedPanes((prev) => ({ ...prev, [path]: false }));
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
  };

  const closeTab = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (maximizedPane === path) setMaximizedPane(null);
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== path);
      if (activePath === path) {
        setActivePath(next[next.length - 1] || null);
      }
      return next;
    });
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFileName.trim().replace(/^\/+/, '');
    if (!clean) return;
    await apiRequest(`${base}/files`, {
      method: 'PUT',
      body: JSON.stringify({ branch: currentBranch, path: clean, content: '' }),
    });
    setNewFileName('');
    setShowNewFile(false);
    await loadBranchFiles(currentBranch);
    openFileTab(clean);
  };

  const importFileList = async (fileList: FileList | File[]) => {
    if (!permissions.canWrite) return;
    setImportingFiles(true);
    setImportNotice(null);
    try {
      const parsed = await parseImportedFiles(fileList);
      if (parsed.files.length === 0) {
        setImportNotice({
          type: 'err',
          text: 'No text or code files found (binary/oversized files are skipped).',
        });
        return;
      }

      const res = await apiRequest<{
        ok: boolean;
        count: number;
        files: Array<{ path: string; language: string }>;
      }>(`${base}/files/batch`, {
        method: 'POST',
        body: JSON.stringify({
          branch: currentBranch,
          files: parsed.files,
          sourceLabel: parsed.sourceSummary,
        }),
      });

      await loadBranchFiles(currentBranch);

      // Focus an imported HTML file if present, otherwise first imported code file
      const htmlMatch = parsed.files.find((f) => /\.html?$/i.test(f.path));
      const firstOpen = htmlMatch?.path || parsed.files[0]?.path;
      if (firstOpen) {
        openFileTab(firstOpen);
      }

      if (repo && firebaseUser && currentUser) {
        for (const f of parsed.files.slice(0, 30)) {
          const matched = res.files.find((rf) => rf.path === f.path);
          syncRepoFileToFirestore({
            repo,
            branchName: currentBranch,
            filePath: f.path,
            content: f.content,
            language: matched?.language || 'plaintext',
            username: currentUser.username,
            allowedFirebaseUids,
          });
        }
      }

      setImportNotice({
        type: 'ok',
        text: `Imported ${res.count} file${res.count === 1 ? '' : 's'}${
          parsed.skippedCount > 0 ? ` (${parsed.skippedCount} skipped)` : ''
        }.`,
      });
    } catch (err) {
      setImportNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to import files.',
      });
    } finally {
      setImportingFiles(false);
    }
  };

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    await importFileList(fileList);
    e.target.value = '';
  };

  const handleSidebarDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (!permissions.canWrite) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      await importFileList(e.dataTransfer.files);
    }
  };

  const handleRenameFile = async (oldPath: string) => {
    const clean = renameValue.trim().replace(/^\/+/, '');
    setRenamingPath(null);
    if (!clean || clean === oldPath) return;
    await apiRequest(`${base}/files/rename`, {
      method: 'POST',
      body: JSON.stringify({ branch: currentBranch, oldPath, newPath: clean }),
    });
    setOpenTabs((prev) => prev.map((p) => (p === oldPath ? clean : p)));
    if (activePath === oldPath) setActivePath(clean);
    loadBranchFiles(currentBranch);
  };

  const handleDeleteFile = async (path: string) => {
    await apiRequest(
      `${base}/files?branch=${encodeURIComponent(currentBranch)}&path=${encodeURIComponent(path)}`,
      { method: 'DELETE' }
    );
    setOpenTabs((prev) => prev.filter((p) => p !== path));
    if (activePath === path) setActivePath(null);
    loadBranchFiles(currentBranch);
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBranchInput.trim()) return;
    const res = await apiRequest<{ branch: { name: string } }>(`${base}/branches`, {
      method: 'POST',
      body: JSON.stringify({ name: newBranchInput.trim(), sourceBranch: currentBranch }),
    });
    setNewBranchInput('');
    setShowNewBranch(false);
    await loadRepoMetadata();
    setCurrentBranch(res.branch.name);
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canWrite) return;
    if (activeFile) {
      await persistFile(activeFile.path, activeFile.content, false, activeFile.language);
    }
    const res = await apiRequest<{ commit: CommitRecord }>(`${base}/commits`, {
      method: 'POST',
      body: JSON.stringify({
        branch: currentBranch,
        message: commitMessage.trim() || 'Update project files',
      }),
    });
    if (repo && firebaseUser && currentUser && res.commit) {
      syncCommitToFirestore({
        repo,
        commit: res.commit,
        username: currentUser.username,
        allowedFirebaseUids,
      });
    }
    setCommitMessage('');
    setShowCommitBar(false);
    loadBranchFiles(currentBranch);
    loadRepoMetadata();
  };

  const handleFormatActive = () => {
    if (!activeFile || !permissions.canWrite) return;
    const formatted = formatCode(activeFile.content, activeFile.language);
    handleFileContentChange(activeFile.path, formatted);
  };

  const handleCreateReadme = async () => {
    if (!permissions.canWrite || !repo) return;
    await apiRequest(`${base}/files`, {
      method: 'PUT',
      body: JSON.stringify({
        branch: currentBranch,
        path: 'README.md',
        content: `# ${repo.name}\n\n${repo.description || 'Project documentation.'}\n`,
      }),
    });
    await loadBranchFiles(currentBranch);
    setRepoTab('code');
    openFileTab('README.md');
  };

  const handlePublishToggle = async () => {
    if (!repo || !permissions.canAdmin) return;
    const nextVis = repo.visibility === 'public' ? 'private' : 'public';
    await apiRequest(base, {
      method: 'PATCH',
      body: JSON.stringify({ visibility: nextVis }),
    });
    loadRepoMetadata();
  };

  const handleStar = async () => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`${base}/star`, { method: 'POST' });
    loadRepoMetadata();
  };

  const handleBookmark = async () => {
    if (!currentUser) return onRequireAuth();
    await apiRequest(`${base}/bookmark`, { method: 'POST' });
    loadRepoMetadata();
  };

  const handleFork = async () => {
    if (!currentUser) return onRequireAuth();
    const res = await apiRequest<{ owner: string; name: string }>(`${base}/fork`, {
      method: 'POST',
    });
    onNavigate(`/repo/${res.owner}/${res.name}`);
  };

  const addConsoleEntry = useCallback((entry: ConsoleEntry) => {
    setConsoleEntries((prev) => [...prev.slice(-149), entry]);
  }, []);

  const renderTree = (nodes: TreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (node.isFolder) {
        const isOpen = expandedFolders[node.path] !== false;
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() =>
                setExpandedFolders((prev) => ({ ...prev, [node.path]: !isOpen }))
              }
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full h-7 pr-2 flex items-center gap-1.5 text-xs text-[#5c6370] dark:text-[#9b9ea8] hover:bg-[#e5e8ee] dark:hover:bg-[#2c303a] hover:text-[#181a1f] dark:hover:text-[#f0f2f5] cursor-pointer"
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-[#9b9ea8] shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-[#9b9ea8] shrink-0" />
              )}
              <span className="truncate font-mono text-[12px]">{node.name}</span>
            </button>
            {isOpen && renderTree(node.children, depth + 1)}
          </div>
        );
      }

      const isActive = activePath === node.path;
      const isRenaming = renamingPath === node.path;
      const badge = getFileBadge(node.path, node.file?.language || 'plaintext');

      if (isRenaming) {
        return (
          <div
            key={node.path}
            style={{ paddingLeft: `${12 + depth * 12}px` }}
            className="pr-2 py-0.5"
          >
            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={() => handleRenameFile(node.path)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRenameFile(node.path);
                if (e.key === 'Escape') setRenamingPath(null);
              }}
              autoFocus
              className="w-full h-6 px-1.5 text-xs font-mono rounded border border-[#0ebeff] bg-white dark:bg-[#131417]"
            />
          </div>
        );
      }

      return (
        <div
          key={node.path}
          style={{ paddingLeft: `${10 + depth * 12}px` }}
          className={`group h-7 pr-2 flex items-center justify-between gap-1 text-xs cursor-pointer ${
            isActive
              ? 'bg-[#e3e6ed] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#ffffff] font-semibold'
              : 'text-[#181a1f] dark:text-[#d5d8de] hover:bg-[#eaeef4] dark:hover:bg-[#262832]'
          }`}
          onClick={() => openFileTab(node.path)}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: badge.bg, color: badge.fg }}
              className="w-4 h-4 rounded-[2px] font-mono text-[9px] font-bold flex items-center justify-center shrink-0"
            >
              {badge.text}
            </span>
            <span className={`truncate font-mono text-[12px] ${isActive ? 'italic' : ''}`}>
              {node.name}
            </span>
            {dirtyPaths[node.path] && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#eab308] shrink-0" />
            )}
          </div>

          {permissions.canWrite && (
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenamingPath(node.path);
                  setRenameValue(node.path);
                }}
                title="Rename file"
                className="p-1 text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteFile(node.path);
                }}
                title="Delete file"
                className="p-1 text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#cf222e] dark:hover:text-[#ff7b72]"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      );
    });
  };

  if (loadError) {
    return (
      <div className="max-w-[560px] mx-auto px-4 py-12">
        <div className="rounded border border-[#cfd5de] dark:border-[#2c303a] bg-white dark:bg-[#1e1f26] p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-[#181a1f] dark:text-[#f0f2f5]">{loadError}</p>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="h-8 px-3 rounded bg-[#238636] text-white text-xs font-medium cursor-pointer"
          >
            Back to Discover
          </button>
        </div>
      </div>
    );
  }

  if (!repo) {
    return (
      <div className="p-8 text-center text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8]">
        Loading repository...
      </div>
    );
  }

  const visibleStackedPaths = maximizedPane ? [maximizedPane] : openTabs;

  return (
    <div className="flex flex-col h-[calc(100vh-48px)]">
      {/* Compact Classic Repository Header */}
      <div className="bg-[#ffffff] dark:bg-[#18191e] border-b border-[#cfd5de] dark:border-[#2c303a] px-4 pt-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <button
              type="button"
              onClick={() => onNavigate(`/profile/${repo.owner_username}`)}
              className="text-xs font-mono font-medium text-[#0969da] dark:text-[#0ebeff] hover:underline cursor-pointer"
            >
              {repo.owner_username}
            </button>
            <span className="text-[#5c6370] dark:text-[#9b9ea8]">/</span>
            <span className="text-sm font-mono font-bold text-[#181a1f] dark:text-[#f0f2f5]">
              {repo.name}
            </span>
            <span className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] inline-flex items-center gap-1 ml-1">
              {repo.visibility === 'private' ? (
                <>
                  <Lock className="w-3 h-3" />
                  <span>private</span>
                </>
              ) : (
                <>
                  <Globe className="w-3 h-3" />
                  <span>public</span>
                </>
              )}
            </span>
            {repo.forked_from && (
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    `/repo/${repo.forked_from!.owner_username}/${repo.forked_from!.name}`
                  )
                }
                className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#0ebeff] ml-2 cursor-pointer"
              >
                forked from {repo.forked_from.owner_username}/{repo.forked_from.name}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Real-time Active Collaborators Presence Badges (No PFPs) */}
            {liveCollaborators.length > 0 && permissions.canWrite && (
              <div className="flex items-center gap-2 mr-1 pr-2 border-r border-[#cfd5de] dark:border-[#2c303a]">
                {presenceToast && (
                  <span className="text-[11px] font-mono text-[#0969da] dark:text-[#0ebeff]">
                    {presenceToast}
                  </span>
                )}
                <div className="flex items-center gap-1">
                  {liveCollaborators.map((collab) => (
                    <div key={collab.clientId} className="relative group">
                      <div
                        style={{ backgroundColor: collab.color }}
                        className="h-6 px-1.5 rounded-sm border border-white/20 text-white text-[10px] font-mono font-bold flex items-center justify-center"
                      >
                        @{collab.username}
                      </div>
                      <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-0 top-7 z-50 px-2 py-1 rounded bg-[#18191e] text-white text-[11px] whitespace-nowrap shadow-lg border border-[#2c303a]">
                        <span className="font-mono font-semibold">@{collab.username}</span>
                        {collab.activeFile && (
                          <span className="text-[#9b9ea8] ml-1.5 font-mono">
                            {collab.activeFile}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <a
              href={`${base}/download/zip?branch=${encodeURIComponent(currentBranch)}`}
              download={`${repo.name}-${currentBranch}.zip`}
              className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] hover:bg-[#e5e8ee] dark:hover:bg-[#3a3f4b] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download ZIP</span>
            </a>

            {permissions.canAdmin && (
              <button
                type="button"
                onClick={handlePublishToggle}
                className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium hover:bg-[#e5e8ee] dark:hover:bg-[#3a3f4b] cursor-pointer"
              >
                {repo.visibility === 'private' ? 'Publish' : 'Make Private'}
              </button>
            )}

            <button
              type="button"
              onClick={handleStar}
              className={`h-7 px-2.5 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                repo.is_starred
                  ? 'border-[#eab308] bg-[#fff8c5] dark:bg-[#eab308]/15 text-[#9a6700] dark:text-[#eab308]'
                  : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${repo.is_starred ? 'fill-current' : ''}`} />
              <span>{repo.is_starred ? 'Starred' : 'Star'}</span>
              <span className="font-mono tabular-nums text-[11px]">{repo.stars_count}</span>
            </button>

            <button
              type="button"
              onClick={handleFork}
              className="h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <GitFork className="w-3.5 h-3.5" />
              <span>Fork</span>
              <span className="font-mono tabular-nums text-[11px]">{repo.forks_count}</span>
            </button>

            <button
              type="button"
              onClick={handleBookmark}
              title="Bookmark repository"
              className={`h-7 px-2 rounded border text-xs flex items-center cursor-pointer ${
                repo.is_bookmarked
                  ? 'border-[#0ebeff] bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff]'
                  : 'border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a]'
              }`}
            >
              <Bookmark className={`w-3.5 h-3.5 ${repo.is_bookmarked ? 'fill-current' : ''}`} />
            </button>
          </div>
        </div>

        {/* Repository Sub-Navigation */}
        <nav className="flex items-center gap-1 overflow-x-auto text-xs font-medium">
          {[
            { id: 'overview', label: 'Overview', icon: BookOpen },
            ...(permissions.canWrite ? [{ id: 'code', label: 'Editor', icon: Code2 }] : []),
            { id: 'commits', label: 'Commits', icon: GitCommitHorizontal },
            { id: 'pulls', label: 'Pull Requests', icon: GitPullRequest },
            { id: 'issues', label: 'Issues', icon: CircleDot },
            { id: 'discussions', label: 'Discussions', icon: MessageSquare },
            { id: 'activity', label: 'Activity', icon: Activity },
            ...(permissions.canAdmin ? [{ id: 'settings', label: 'Settings', icon: Settings }] : []),
          ].map((item) => {
            const Icon = item.icon;
            const active = repoTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRepoTab(item.id as typeof repoTab)}
                className={`px-3 py-1.5 border-b-2 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#47cf73] text-[#181a1f] dark:text-[#f0f2f5]'
                    : 'border-transparent text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-[#f0f2f5]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* OVERVIEW + README TAB */}
      {repoTab === 'overview' && (
        <div className="flex-1 overflow-y-auto bg-[#f1f3f6] dark:bg-[#131417]">
          <RepoOverview
            repo={repo}
            branch={currentBranch}
            branches={branches}
            files={files}
            latestCommit={latestCommit}
            collaborators={collaborators}
            permissions={permissions}
            onBranchChange={setCurrentBranch}
            onOpenEditor={(filePath) => {
              if (!permissions.canWrite) return;
              if (filePath) openFileTab(filePath);
              setRepoTab('code');
            }}
            onCreateReadme={handleCreateReadme}
            onForkRepo={handleFork}
            onNavigate={onNavigate}
          />
        </div>
      )}

      {/* GIT WORKFLOW TABS */}
      {repoTab !== 'overview' && repoTab !== 'code' && (
        <div className="flex-1 overflow-y-auto bg-[#f1f3f6] dark:bg-[#131417]">
          <RepoGitTabs
            activeTab={repoTab}
            repo={repo}
            branch={currentBranch}
            branches={branches}
            permissions={permissions}
            collaborators={collaborators}
            currentUser={currentUser}
            theme={theme}
            onSetTheme={onSetTheme}
            onNavigate={onNavigate}
            onRequireAuth={onRequireAuth}
            onRepoUpdated={loadRepoMetadata}
            onFilesRestored={() => loadBranchFiles(currentBranch, permissions.canWrite)}
          />
        </div>
      )}

      {/* ACCESS RESTRICTED GUARD IF USER LACKS WRITE PERMISSION */}
      {repoTab === 'code' && !permissions.canWrite && (
        <div className="flex-1 overflow-y-auto bg-[#f1f3f6] dark:bg-[#131417] p-8 flex items-center justify-center">
          <div className="max-w-md w-full rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] p-6 text-center space-y-4">
            <div className="w-10 h-10 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#131417] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5 text-[#cf222e] dark:text-[#ff7b72]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
                Code Editor Access Restricted
              </h2>
              <p className="text-xs text-[#5c6370] dark:text-[#9b9ea8] mt-1.5 leading-relaxed">
                Only the repository owner and invited collaborators with write or admin access can open the code editor for {repo.owner_username}/{repo.name}.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRepoTab('overview')}
                className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium cursor-pointer"
              >
                Back to Overview
              </button>
              <a
                href={`${base}/download/zip?branch=${encodeURIComponent(currentBranch)}`}
                download={`${repo.name}-${currentBranch}.zip`}
                className="h-8 px-3 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#f8f9fb] dark:bg-[#2c303a] text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download ZIP</span>
              </a>
              <button
                type="button"
                onClick={handleFork}
                className="h-8 px-3 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <GitFork className="w-3.5 h-3.5" />
                <span>Fork to Edit</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CODEPEN-STYLE STACKED + MULTI-FILE EDITOR WORKBENCH */}
      {repoTab === 'code' && permissions.canWrite && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Far-Left Vertical Icon Rail matching reference screenshot */}
            <aside className="w-14 shrink-0 bg-[#e8ebf0] dark:bg-[#0f1014] border-r border-[#cfd5de] dark:border-[#2c303a] flex flex-col justify-between py-2 select-none">
              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowFilesSidebar((s) => !s)}
                  className={`w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] cursor-pointer ${
                    showFilesSidebar
                      ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#ffffff] font-semibold'
                      : 'text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white'
                  }`}
                >
                  <Folder className="w-4 h-4" />
                  <span>Files</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowChat((c) => {
                      const next = !c;
                      if (next) {
                        setShowAi(false);
                        setUnreadChatCount(0);
                      }
                      return next;
                    });
                  }}
                  className={`relative w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] cursor-pointer ${
                    showChat
                      ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#ffffff] font-semibold'
                      : 'text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Chat</span>
                  {unreadChatCount > 0 && !showChat && (
                    <span className="absolute top-1 right-1.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[#238636] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setRepoTab('commits')}
                  className="w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                >
                  <History className="w-4 h-4" />
                  <span>History</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRepoTab('pulls')}
                  className="w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                >
                  <GitPullRequest className="w-4 h-4" />
                  <span>Pulls</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRepoTab('issues')}
                  className="w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                >
                  <CircleDot className="w-4 h-4" />
                  <span>Issues</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRepoTab(permissions.canAdmin ? 'settings' : 'activity')}
                  className="w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>Collab</span>
                </button>
              </div>

              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowAi((a) => !a);
                    setShowChat(false);
                  }}
                  className={`w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] cursor-pointer ${
                    showAi
                      ? 'bg-[#ffffff] dark:bg-[#2c303a] text-[#181a1f] dark:text-[#ffffff] font-semibold'
                      : 'text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white'
                  }`}
                >
                  <Code2 className="w-4 h-4" />
                  <span>AI</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className={`w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] cursor-pointer ${
                    showPreview
                      ? 'text-[#0969da] dark:text-[#47cf73]'
                      : 'text-[#5c6370] dark:text-[#9b9ea8]'
                  }`}
                >
                  <Eye className="w-4 h-4" />
                  <span>Preview</span>
                </button>

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="w-12 py-1.5 rounded-[2px] flex flex-col items-center gap-0.5 text-[10px] text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span>Settings</span>
                </button>
              </div>
            </aside>

            {/* Files Sidebar with ZIP / HTML / Code File Drag & Drop Import */}
            {showFilesSidebar && (
              <aside
                onDragOver={(e) => {
                  if (!permissions.canWrite) return;
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                }}
                onDrop={handleSidebarDrop}
                className={`w-56 shrink-0 border-r border-[#cfd5de] dark:border-[#2c303a] bg-[#f4f5f7] dark:bg-[#1e1f26] flex flex-col transition-colors ${
                  dragActive ? 'ring-2 ring-inset ring-[#0ebeff] bg-[#0ebeff]/5' : ''
                }`}
              >
                <div className="h-9 px-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between gap-1 shrink-0">
                  <span className="text-xs font-semibold text-[#181a1f] dark:text-[#f0f2f5]">
                    Files
                  </span>
                  {permissions.canWrite && (
                    <div className="flex items-center gap-1">
                      <input
                        ref={uploadInputRef}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={handleUploadFiles}
                      />
                      <button
                        type="button"
                        disabled={importingFiles}
                        onClick={() => uploadInputRef.current?.click()}
                        title="Import .zip, .html, or any code file"
                        className="h-6 px-2 rounded bg-[#e5e8ee] dark:bg-[#3a3f4b] hover:bg-[#d5d9e2] dark:hover:bg-[#4a505e] disabled:opacity-60 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{importingFiles ? '...' : 'Import'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowNewFile((s) => !s)}
                        title="New file"
                        className="h-6 w-6 rounded bg-[#e5e8ee] dark:bg-[#3a3f4b] hover:bg-[#d5d9e2] dark:hover:bg-[#4a505e] flex items-center justify-center cursor-pointer"
                      >
                        <FilePlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowNewFile(true);
                          setNewFileName('src/');
                        }}
                        title="New folder path"
                        className="h-6 w-6 rounded bg-[#e5e8ee] dark:bg-[#3a3f4b] hover:bg-[#d5d9e2] dark:hover:bg-[#4a505e] flex items-center justify-center cursor-pointer"
                      >
                        <FolderPlus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {importNotice && (
                  <div
                    className={`px-2.5 py-1.5 text-[11px] border-b border-[#cfd5de] dark:border-[#2c303a] ${
                      importNotice.type === 'err'
                        ? 'bg-[#ffebe9] dark:bg-[#f85149]/15 text-[#cf222e] dark:text-[#ff7b72]'
                        : 'bg-[#dafbe1] dark:bg-[#238636]/20 text-[#1a7f37] dark:text-[#47cf73]'
                    }`}
                  >
                    {importNotice.text}
                  </div>
                )}

                {/* Search files... */}
                <div className="px-2.5 py-2 border-b border-[#cfd5de] dark:border-[#2c303a] space-y-2 shrink-0">
                  <div className="relative">
                    <input
                      type="text"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder="Search files..."
                      className="w-full h-7 pl-2.5 pr-7 rounded bg-[#ffffff] dark:bg-[#2c303a] border border-[#cfd5de] dark:border-[#3a3f4b] text-xs focus:outline-none focus:border-[#0ebeff]"
                    />
                    <Search className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] absolute right-2 top-1/2 -translate-y-1/2" />
                  </div>

                  {/* Thin file count bar */}
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-[#d0d5dd] dark:bg-[#2c303a] overflow-hidden">
                      <div
                        className="h-full bg-[#eab308]"
                        style={{ width: `${Math.min(100, Math.max(15, files.length * 12))}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] tabular-nums shrink-0">
                      {files.length} Files
                    </span>
                  </div>
                  {permissions.canWrite && (
                    <p className="text-[10px] font-mono text-[#5c6370] dark:text-[#9b9ea8] leading-tight">
                      Drop .zip, .html, or any code file here
                    </p>
                  )}
                </div>

                {showNewFile && (
                  <form
                    onSubmit={handleCreateFile}
                    className="p-2 border-b border-[#cfd5de] dark:border-[#2c303a] space-y-1.5"
                  >
                    <input
                      type="text"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      placeholder="path/file.ext"
                      autoFocus
                      className="w-full h-7 px-2 rounded border border-[#0ebeff] bg-white dark:bg-[#131417] text-xs font-mono"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setShowNewFile(false)}
                        className="h-6 px-2 text-[11px] text-[#5c6370] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="h-6 px-2 rounded bg-[#238636] text-white text-[11px] cursor-pointer"
                      >
                        Create
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex-1 overflow-y-auto py-1">{renderTree(fileTree)}</div>

                {/* Bottom Files Sidebar Quick Actions */}
                <div className="p-2.5 border-t border-[#cfd5de] dark:border-[#2c303a] space-y-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setLayoutMode((m) => (m === 'stacked' ? 'split' : 'stacked'))
                    }
                    className="w-full h-7 px-2 rounded-[2px] bg-[#e5e8ee] dark:bg-[#3a3f4b] hover:bg-[#d5d9e2] dark:hover:bg-[#4a505e] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>{layoutMode === 'stacked' ? 'Split Panes' : 'Stacked Panes'}</span>
                  </button>
                  {permissions.canWrite && (
                    <button
                      type="button"
                      onClick={() => setShowCommitBar((s) => !s)}
                      className="w-full h-7 px-2 rounded-[2px] bg-[#e5e8ee] dark:bg-[#3a3f4b] hover:bg-[#d5d9e2] dark:hover:bg-[#4a505e] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <GitCommitHorizontal className="w-3.5 h-3.5" />
                      <span>Commit Snapshot</span>
                    </button>
                  )}
                </div>
              </aside>
            )}

            {/* Center Editor Area */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#ffffff] dark:bg-[#131417]">
              {/* Compact Editor Utility Toolbar */}
              <div className="h-9 px-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f4f5f7] dark:bg-[#1e1f26] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center gap-1">
                    <GitBranch className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                    <select
                      value={currentBranch}
                      onChange={(e) => setCurrentBranch(e.target.value)}
                      className="h-6 px-1.5 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] text-[11px] font-mono"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                    {permissions.canWrite && (
                      <button
                        type="button"
                        onClick={() => setShowNewBranch((s) => !s)}
                        title="Create branch"
                        className="h-6 w-6 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {showNewBranch && (
                    <form onSubmit={handleCreateBranch} className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newBranchInput}
                        onChange={(e) => setNewBranchInput(e.target.value)}
                        placeholder="new-branch"
                        autoFocus
                        className="h-6 w-28 px-1.5 rounded border border-[#0ebeff] bg-white dark:bg-[#131417] text-[11px] font-mono"
                      />
                      <button
                        type="submit"
                        className="h-6 px-2 rounded bg-[#238636] text-white text-[11px] cursor-pointer"
                      >
                        Add
                      </button>
                    </form>
                  )}

                  <div className="h-4 w-px bg-[#cfd5de] dark:bg-[#3a3f4b] mx-0.5" />

                  <button
                    type="button"
                    onClick={() => {
                      if (activePath) editorRefs.current[activePath]?.openSearch();
                    }}
                    title="Find & Replace (Ctrl+F)"
                    className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3 h-3" />
                    <span>Find</span>
                  </button>

                  {permissions.canWrite && (
                    <button
                      type="button"
                      onClick={handleFormatActive}
                      title="Format active file (Shift+Alt+F)"
                      className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Format</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setLayoutMode((m) => (m === 'stacked' ? 'split' : 'stacked'))
                    }
                    className={`h-6 px-2 rounded border text-[11px] flex items-center gap-1 cursor-pointer ${
                      layoutMode === 'split'
                        ? 'border-[#0ebeff] bg-[#0ebeff]/15 text-[#0969da] dark:text-[#0ebeff]'
                        : 'border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417]'
                    }`}
                  >
                    {layoutMode === 'stacked' ? (
                      <>
                        <Layers className="w-3 h-3" />
                        <span>Stacked</span>
                      </>
                    ) : (
                      <>
                        <Columns2 className="w-3 h-3" />
                        <span>Split</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative" ref={exportMenuRef}>
                    <button
                      type="button"
                      onClick={() => setExportMenuOpen((o) => !o)}
                      title="Export project or files"
                      className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] hover:bg-[#e5e8ee] dark:hover:bg-[#2c303a] text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Export</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>

                    {exportMenuOpen && (
                      <div className="absolute right-0 mt-1 w-48 rounded border border-[#cfd5de] dark:border-[#2c303a] bg-[#ffffff] dark:bg-[#1e1f26] shadow-lg py-1 z-50">
                        <button
                          type="button"
                          onClick={async () => {
                            setExportMenuOpen(false);
                            await exportProjectAsZip(repo.name, currentBranch, files);
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                        >
                          <FolderArchive className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                          <span>Export ZIP (.zip)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setExportMenuOpen(false);
                            exportBundledHtml(repo.name, files, activeFile);
                          }}
                          className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer"
                        >
                          <FileCode2 className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8]" />
                          <span>Export Bundled HTML</span>
                        </button>
                        {activeFile && (
                          <button
                            type="button"
                            onClick={() => {
                              setExportMenuOpen(false);
                              exportSingleFile(activeFile);
                            }}
                            className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#f1f3f6] dark:hover:bg-[#2c303a] flex items-center gap-2 cursor-pointer truncate"
                          >
                            <Download className="w-3.5 h-3.5 text-[#5c6370] dark:text-[#9b9ea8] shrink-0" />
                            <span className="truncate">Download {activeFile.path}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {activeFile && (
                    <select
                      value={activeFile.language}
                      onChange={(e) => {
                        const lang = e.target.value;
                        setFiles((prev) =>
                          prev.map((f) =>
                            f.path === activeFile.path ? { ...f, language: lang } : f
                          )
                        );
                        if (permissions.canWrite) {
                          persistFile(activeFile.path, activeFile.content, false, lang);
                        }
                      }}
                      aria-label="Syntax language"
                      className="h-6 px-1.5 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] text-[11px] font-mono cursor-pointer"
                    >
                      {EDITOR_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  )}

                  {permissions.canWrite && (
                    <button
                      type="button"
                      onClick={() => setShowCommitBar((s) => !s)}
                      className="h-6 px-2.5 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <GitCommitHorizontal className="w-3 h-3" />
                      <span>Commit</span>
                    </button>
                  )}
                </div>
              </div>

              {showCommitBar && permissions.canWrite && (
                <form
                  onSubmit={handleCommit}
                  className="px-3 py-1.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#0ebeff]/10 flex items-center gap-2 shrink-0"
                >
                  <input
                    type="text"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    placeholder={`Commit message on ${currentBranch}...`}
                    autoFocus
                    className="flex-1 h-7 px-2.5 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-white dark:bg-[#131417] text-xs font-mono"
                  />
                  <button
                    type="submit"
                    className="h-7 px-3 rounded bg-[#238636] text-white text-xs font-semibold cursor-pointer"
                  >
                    Save commit
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCommitBar(false)}
                    className="h-7 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {/* STACKED PANES (CodePen style from screenshot) OR SIDE-BY-SIDE SPLIT */}
              {layoutMode === 'stacked' ? (
                <div className="flex-1 flex flex-col min-h-0 overflow-y-auto divide-y divide-[#cfd5de] dark:divide-[#2c303a]">
                  {visibleStackedPaths.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-xs font-mono text-[#5c6370] dark:text-[#9b9ea8]">
                      Click any file on the left to open an editor pane.
                    </div>
                  ) : (
                    visibleStackedPaths.map((path) => {
                      const file = files.find((f) => f.path === path);
                      if (!file) return null;
                      const badge = getFileBadge(file.path, file.language);
                      const isCollapsed = Boolean(collapsedPanes[path]) && maximizedPane !== path;
                      const isMax = maximizedPane === path;
                      const isActive = activePath === path;
                      const remoteCursorsForFile = liveCollaborators.filter(
                        (c) => c.clientId !== selfClientId && c.activeFile === path
                      );

                      return (
                        <div
                          key={path}
                          onClick={() => setActivePath(path)}
                          className={`flex flex-col min-h-0 ${
                            isCollapsed
                              ? 'shrink-0'
                              : isMax
                                ? 'flex-1 min-h-[320px]'
                                : 'flex-1 min-h-[170px]'
                          }`}
                        >
                          {/* CodePen-style Colored Top Tab Header */}
                          <div className="h-8 bg-[#f4f5f7] dark:bg-[#1e1f26] border-b border-[#cfd5de] dark:border-[#2c303a] flex items-center justify-between pr-2 shrink-0">
                            <div
                              style={{ borderTopColor: badge.bg }}
                              className={`h-full px-3 border-t-2 border-r border-[#cfd5de] dark:border-r-[#2c303a] flex items-center gap-2 ${
                                isActive
                                  ? 'bg-[#ffffff] dark:bg-[#131417] text-[#181a1f] dark:text-[#ffffff]'
                                  : 'bg-[#f4f5f7] dark:bg-[#1e1f26] text-[#5c6370] dark:text-[#d5d8de]'
                              }`}
                            >
                              <span
                                style={{ backgroundColor: badge.bg, color: badge.fg }}
                                className="w-4 h-4 rounded-[2px] font-mono text-[9px] font-bold flex items-center justify-center shrink-0"
                              >
                                {badge.text}
                              </span>
                              <span className="font-mono text-xs font-medium">{file.path}</span>
                              {dirtyPaths[path] && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#eab308]" />
                              )}
                              <button
                                type="button"
                                onClick={(e) => closeTab(path, e)}
                                className="ml-1 p-0.5 rounded hover:bg-[#cfd5de]/50 dark:hover:bg-[#3a3f4b] cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMaximizedPane((cur) => (cur === path ? null : path));
                                }}
                                title={isMax ? 'Restore pane' : 'Maximize pane'}
                                className="p-1 text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                              >
                                {isMax ? (
                                  <Minimize2 className="w-3.5 h-3.5" />
                                ) : (
                                  <Maximize2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isMax) setMaximizedPane(null);
                                  setCollapsedPanes((prev) => ({
                                    ...prev,
                                    [path]: !prev[path],
                                  }));
                                }}
                                title={isCollapsed ? 'Expand pane' : 'Collapse pane'}
                                className="p-1 text-[#5c6370] dark:text-[#9b9ea8] hover:text-[#181a1f] dark:hover:text-white cursor-pointer"
                              >
                                {isCollapsed ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {!isCollapsed && (
                            <div className="flex-1 min-h-0">
                              <CodeMirrorPane
                                ref={(el) => {
                                  editorRefs.current[path] = el;
                                }}
                                value={file.content}
                                language={file.language}
                                theme={theme}
                                readOnly={!permissions.canWrite}
                                remoteCursors={remoteCursorsForFile}
                                onChange={(val) => handleFileContentChange(file.path, val)}
                                onCursorChange={(c) => handleCursorMove(file.path, c)}
                                onSelectionChange={setSelectedSnippet}
                                onSaveShortcut={() => persistFile(file.path, file.content, true)}
                                onFormatShortcut={() => {
                                  if (!permissions.canWrite) return;
                                  handleFileContentChange(
                                    file.path,
                                    formatCode(file.content, file.language)
                                  );
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                /* Side-by-Side Split Editor Mode */
                <div className="flex-1 flex min-h-0">
                  <div className="flex-1 min-w-0 flex flex-col">
                    <div className="h-8 px-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f4f5f7] dark:bg-[#1e1f26] flex items-center justify-between shrink-0">
                      <select
                        value={activePath || ''}
                        onChange={(e) => openFileTab(e.target.value)}
                        className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] text-[11px] font-mono"
                      >
                        {files.map((f) => (
                          <option key={f.path} value={f.path}>
                            {f.path}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1 min-h-0">
                      {activeFile && (
                        <CodeMirrorPane
                          ref={(el) => {
                            editorRefs.current[activeFile.path] = el;
                          }}
                          value={activeFile.content}
                          language={activeFile.language}
                          theme={theme}
                          readOnly={!permissions.canWrite}
                          remoteCursors={liveCollaborators.filter(
                            (c) => c.clientId !== selfClientId && c.activeFile === activeFile.path
                          )}
                          onChange={(val) => handleFileContentChange(activeFile.path, val)}
                          onCursorChange={(c) => handleCursorMove(activeFile.path, c)}
                          onSelectionChange={setSelectedSnippet}
                          onSaveShortcut={() =>
                            persistFile(activeFile.path, activeFile.content, true)
                          }
                          onFormatShortcut={handleFormatActive}
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 border-l border-[#cfd5de] dark:border-[#2c303a] flex flex-col">
                    <div className="h-8 px-2.5 border-b border-[#cfd5de] dark:border-[#2c303a] bg-[#f4f5f7] dark:bg-[#1e1f26] flex items-center justify-between shrink-0">
                      <select
                        value={splitPath || ''}
                        onChange={(e) => setSplitPath(e.target.value)}
                        className="h-6 px-2 rounded border border-[#cfd5de] dark:border-[#3a3f4b] bg-[#ffffff] dark:bg-[#131417] text-[11px] font-mono"
                      >
                        {files.map((f) => (
                          <option key={f.path} value={f.path}>
                            {f.path}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1 min-h-0">
                      {splitFile && (
                        <CodeMirrorPane
                          value={splitFile.content}
                          language={splitFile.language}
                          theme={theme}
                          readOnly={!permissions.canWrite}
                          remoteCursors={liveCollaborators.filter(
                            (c) => c.clientId !== selfClientId && c.activeFile === splitFile.path
                          )}
                          onChange={(val) => handleFileContentChange(splitFile.path, val)}
                          onCursorChange={(c) => handleCursorMove(splitFile.path, c)}
                        />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Console remains accessible below editor even when Preview pane is hidden */}
              {!showPreview && (
                <ConsoleDrawer
                  consoleEntries={consoleEntries}
                  consoleOpen={consoleOpen}
                  onToggleConsole={() => setConsoleOpen((o) => !o)}
                  onClearConsole={() => setConsoleEntries([])}
                  onAskAiDebug={(errText) => {
                    setShowAi(true);
                    setAiTrigger({
                      id: Date.now(),
                      prompt: `Debug this console error in my project:\n${errText}`,
                    });
                  }}
                />
              )}
            </div>

            {/* Right Browser Preview + Console */}
            {showPreview && (
              <div className="w-[38%] min-w-[280px] max-w-[600px] shrink-0 h-full">
                <LivePreviewConsole
                  files={files}
                  activeFile={activeFile}
                  consoleEntries={consoleEntries}
                  consoleOpen={consoleOpen}
                  onToggleConsole={() => setConsoleOpen((o) => !o)}
                  onAddConsoleEntry={addConsoleEntry}
                  onClearConsole={() => setConsoleEntries([])}
                  onAskAiDebug={(errText) => {
                    setShowAi(true);
                    setAiTrigger({
                      id: Date.now(),
                      prompt: `Debug this console error in my project:\n${errText}`,
                    });
                  }}
                />
              </div>
            )}

            {/* Embedded AI Assistant Panel */}
            {showAi && (
              <AiAssistantPanel
                repoName={`${owner}/${repoName}`}
                branch={currentBranch}
                files={files}
                activeFile={activeFile}
                selectedSnippet={selectedSnippet}
                consoleEntries={consoleEntries}
                canWrite={permissions.canWrite}
                externalPromptTrigger={aiTrigger}
                onApplyCodeToFile={(code) => {
                  if (activeFile) {
                    handleFileContentChange(activeFile.path, code);
                    persistFile(activeFile.path, code, true);
                  }
                }}
                onCreateFileFromAi={async (filename, code) => {
                  await apiRequest(`${base}/files`, {
                    method: 'PUT',
                    body: JSON.stringify({
                      branch: currentBranch,
                      path: filename,
                      content: code,
                    }),
                  });
                  await loadBranchFiles(currentBranch);
                  openFileTab(filename);
                }}
                onClose={() => setShowAi(false)}
              />
            )}

            {/* Real-Time Persistent Collaborator Chat Panel */}
            {showChat && (
              <CollabChatPanel
                repo={repo}
                branch={currentBranch}
                currentUser={currentUser}
                firebaseUser={firebaseUser}
                liveCollaborators={liveCollaborators}
                localMessages={localChatMessages}
                firestoreMessages={firestoreChatMessages}
                onSendMessage={handleSendChatMessage}
                onConnectGoogle={onConnectGoogle}
                onClose={() => setShowChat(false)}
              />
            )}
          </div>

          {/* Bottom Editor Status Bar matching screenshot */}
          <footer className="h-7 px-3 border-t border-[#cfd5de] dark:border-[#2c303a] bg-[#e8ebf0] dark:bg-[#0f1014] flex items-center justify-between text-[11px] font-mono text-[#5c6370] dark:text-[#9b9ea8] shrink-0">
            <div className="flex items-center gap-3">
              {permissions.canWrite ? (
                <span className="flex items-center gap-1">
                  <Check className="w-3 h-3 text-[#47cf73]" />
                  <span>{saveState === 'saving' ? 'Saving...' : 'Saved'}</span>
                </span>
              ) : (
                <span>Read-only (Fork to edit)</span>
              )}
              <span className="tabular-nums">
                Ln {cursorPos.line}, Col {cursorPos.col}
              </span>
              {selectedSnippet && (
                <span>{selectedSnippet.length} chars selected</span>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-1.5">
              {repo.visibility === 'public' ? (
                <>
                  <Globe className="w-3 h-3" />
                  <span>Public</span>
                </>
              ) : (
                <>
                  <Lock className="w-3 h-3" />
                  <span>Private</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConsoleOpen((o) => !o)}
                className="hover:text-[#181a1f] dark:hover:text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Terminal className="w-3 h-3" />
                <span>Console</span>
                {consoleEntries.filter((e) => e.level === 'error').length > 0 && (
                  <span className="px-1 rounded bg-[#cf222e] text-white text-[10px] font-bold tabular-nums">
                    {consoleEntries.filter((e) => e.level === 'error').length}
                  </span>
                )}
              </button>
              <span className="italic">{activeFile ? activeFile.path : 'No file selected'}</span>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
};
