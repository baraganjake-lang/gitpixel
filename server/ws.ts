import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { getUserBySessionToken, parseCookies, SESSION_COOKIE_NAME } from './auth.ts';
import { db } from './db.ts';

export interface CollaboratorPresence {
  clientId: string;
  userId: number | null;
  username: string;
  displayName: string;
  avatarUrl: string;
  color: string;
  activeFile: string | null;
  cursor: {
    line: number;
    col: number;
    offset: number;
    selectionEnd?: number;
  } | null;
}

interface ClientMeta {
  ws: WebSocket;
  clientId: string;
  userId: number | null;
  username: string;
  displayName: string;
  avatarUrl: string;
  color: string;
  roomKey: string | null;
  canWrite: boolean;
  activeFile: string | null;
  cursor: CollaboratorPresence['cursor'];
}

const CURSOR_PALETTE = [
  '#0969da',
  '#1a7f37',
  '#9a6700',
  '#bf3989',
  '#8250df',
  '#cf222e',
  '#0e8a16',
  '#1b7c83',
];

function pickColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return CURSOR_PALETTE[hash % CURSOR_PALETTE.length];
}

const allSockets = new Set<WebSocket>();
const rooms = new Map<string, Set<ClientMeta>>();
const userSockets = new Map<number, Set<ClientMeta>>();

function checkRepoRoomAccess(
  repoId: number,
  userId: number | null
): { allowed: boolean; canWrite: boolean } {
  if (userId === null) {
    return { allowed: false, canWrite: false };
  }
  const repo = db
    .prepare('SELECT id, owner_id, visibility FROM repositories WHERE id = ?')
    .get(repoId) as { id: number; owner_id: number; visibility: 'public' | 'private' } | undefined;

  if (!repo) return { allowed: false, canWrite: false };
  if (repo.owner_id === userId) {
    return { allowed: true, canWrite: true };
  }

  const collab = db
    .prepare(`SELECT role FROM collaborators WHERE repo_id = ? AND user_id = ? AND status = 'accepted'`)
    .get(repo.id, userId) as { role: 'read' | 'write' | 'admin' } | undefined;
  const collabRole = collab ? collab.role : null;

  const canWrite = collabRole === 'write' || collabRole === 'admin';
  // Only users with write/admin edit access may join live code editor rooms
  return { allowed: canWrite, canWrite };
}

function getRoomCollaborators(roomKey: string): CollaboratorPresence[] {
  const clients = rooms.get(roomKey);
  if (!clients) return [];
  const seen = new Map<string, CollaboratorPresence>();
  for (const c of clients) {
    const key = c.userId ? `u:${c.userId}` : `c:${c.clientId}`;
    seen.set(key, {
      clientId: c.clientId,
      userId: c.userId,
      username: c.username,
      displayName: c.displayName,
      avatarUrl: c.avatarUrl,
      color: c.color,
      activeFile: c.activeFile,
      cursor: c.cursor,
    });
  }
  return Array.from(seen.values());
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function broadcastGlobal(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const ws of allSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(serialized);
    }
  }
}

export function broadcastToRoom(roomKey: string, payload: unknown, exclude?: ClientMeta): void {
  const clients = rooms.get(roomKey);
  if (!clients) return;
  const serialized = JSON.stringify(payload);
  for (const client of clients) {
    if (client !== exclude && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

export function broadcastToRepo(repoId: number, payload: unknown): void {
  const prefix = `${repoId}:`;
  const serialized = JSON.stringify(payload);
  for (const [roomKey, clients] of rooms.entries()) {
    if (roomKey.startsWith(prefix)) {
      for (const client of clients) {
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.send(serialized);
        }
      }
    }
  }
}

export function pushNotificationToUser(userId: number, notification: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  const serialized = JSON.stringify({ type: 'notification:new', notification });
  for (const client of sockets) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

export function initWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    allSockets.add(ws);
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    const authUser = getUserBySessionToken(token);
    const clientId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

    const meta: ClientMeta = {
      ws,
      clientId,
      userId: authUser ? authUser.id : null,
      username: authUser ? authUser.username : `guest_${clientId.slice(-4)}`,
      displayName: authUser ? authUser.display_name : 'Guest Viewer',
      avatarUrl: '',
      color: pickColor(authUser ? authUser.username : clientId),
      roomKey: null,
      canWrite: false,
      activeFile: null,
      cursor: null,
    };

    if (meta.userId) {
      if (!userSockets.has(meta.userId)) {
        userSockets.set(meta.userId, new Set());
      }
      userSockets.get(meta.userId)!.add(meta);
    }

    const leaveCurrentRoom = () => {
      if (!meta.roomKey) return;
      const room = rooms.get(meta.roomKey);
      if (room) {
        room.delete(meta);
        broadcastToRoom(meta.roomKey, {
          type: 'user:left',
          clientId: meta.clientId,
          userId: meta.userId,
          username: meta.username,
          collaborators: getRoomCollaborators(meta.roomKey),
        });
        if (room.size === 0) {
          rooms.delete(meta.roomKey);
        }
      }
      meta.roomKey = null;
      meta.canWrite = false;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'auth:refresh') {
        const refreshedCookies = typeof msg.cookie === 'string' ? parseCookies(msg.cookie) : cookies;
        const freshUser = getUserBySessionToken(refreshedCookies[SESSION_COOKIE_NAME] || token);
        if (freshUser) {
          if (meta.userId && userSockets.has(meta.userId)) {
            userSockets.get(meta.userId)!.delete(meta);
          }
          meta.userId = freshUser.id;
          meta.username = freshUser.username;
          meta.displayName = freshUser.display_name;
          meta.avatarUrl = '';
          meta.color = pickColor(freshUser.username);
          if (!userSockets.has(meta.userId)) {
            userSockets.set(meta.userId, new Set());
          }
          userSockets.get(meta.userId)!.add(meta);
          if (meta.roomKey) {
            const repoId = Number(meta.roomKey.split(':')[0]);
            const access = checkRepoRoomAccess(repoId, meta.userId);
            if (!access.allowed) {
              leaveCurrentRoom();
              return;
            }
            meta.canWrite = access.canWrite;
            broadcastToRoom(meta.roomKey, {
              type: 'room:state',
              collaborators: getRoomCollaborators(meta.roomKey),
            });
          }
        }
        return;
      }

      if (msg.type === 'room:join') {
        const repoId = Number(msg.repoId);
        const branch = String(msg.branch || 'main');
        if (!Number.isFinite(repoId)) return;

        const access = checkRepoRoomAccess(repoId, meta.userId);
        if (!access.allowed) {
          sendJson(ws, {
            type: 'room:error',
            error: 'Write access required to enter the live code editor.',
          });
          return;
        }

        const nextRoom = `${repoId}:${branch}`;
        if (meta.roomKey === nextRoom) return;
        leaveCurrentRoom();
        meta.roomKey = nextRoom;
        meta.canWrite = access.canWrite;
        meta.activeFile = typeof msg.activeFile === 'string' ? msg.activeFile : null;
        if (!rooms.has(nextRoom)) {
          rooms.set(nextRoom, new Set());
        }
        rooms.get(nextRoom)!.add(meta);

        const collaborators = getRoomCollaborators(nextRoom);
        sendJson(ws, {
          type: 'room:state',
          selfClientId: meta.clientId,
          collaborators,
        });
        broadcastToRoom(
          nextRoom,
          {
            type: 'user:joined',
            clientId: meta.clientId,
            userId: meta.userId,
            username: meta.username,
            displayName: meta.displayName,
            avatarUrl: '',
            collaborators,
          },
          meta
        );
        return;
      }

      if (msg.type === 'room:leave') {
        leaveCurrentRoom();
        return;
      }

      if (!meta.roomKey || !meta.canWrite) return;

      if (msg.type === 'cursor:move') {
        meta.activeFile = typeof msg.path === 'string' ? msg.path : meta.activeFile;
        const cursor = msg.cursor as CollaboratorPresence['cursor'];
        meta.cursor = cursor;
        broadcastToRoom(
          meta.roomKey,
          {
            type: 'cursor:update',
            clientId: meta.clientId,
            userId: meta.userId,
            username: meta.username,
            avatarUrl: '',
            color: meta.color,
            path: meta.activeFile,
            cursor,
          },
          meta
        );
        return;
      }

      if (msg.type === 'file:edit') {
        if (!meta.canWrite) return;
        if (typeof msg.path !== 'string' || typeof msg.content !== 'string') return;
        broadcastToRoom(
          meta.roomKey,
          {
            type: 'file:update',
            clientId: meta.clientId,
            userId: meta.userId,
            username: meta.username,
            path: msg.path,
            content: msg.content,
            version: msg.version,
          },
          meta
        );
      }
    });

    ws.on('close', () => {
      allSockets.delete(ws);
      leaveCurrentRoom();
      if (meta.userId && userSockets.has(meta.userId)) {
        const set = userSockets.get(meta.userId)!;
        set.delete(meta);
        if (set.size === 0) {
          userSockets.delete(meta.userId);
        }
      }
    });
  });

  return wss;
}
