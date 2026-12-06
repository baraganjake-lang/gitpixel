import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type Request, type Response } from 'express';
import JSZip from 'jszip';
import {
  type AuthedRequest,
  clearSessionCookie,
  createSession,
  formatAuthUser,
  hashPassword,
  isRootAdminUsername,
  parseCookies,
  parseSkillsJson,
  type RawUserRow,
  requireAdmin,
  requireAuth,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  USER_PUBLIC_SELECT,
  verifyPassword,
} from './auth.ts';
import { db } from './db.ts';
import { AI_MODELS, handleAiChatStream } from './ai.ts';
import { inferLanguageFromPath, REPO_TEMPLATES } from './templates.ts';
import { broadcastGlobal, broadcastToRepo, broadcastToRoom, pushNotificationToUser } from './ws.ts';

let firebaseWebApiKey = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    firebaseWebApiKey = parsed.apiKey || '';
  }
} catch {
  firebaseWebApiKey = '';
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string;
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || !firebaseWebApiKey) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        photoUrl?: string;
      }>;
    };
    const fbUser = data.users?.[0];
    if (!fbUser?.localId || !fbUser.emailVerified) return null;
    return {
      uid: fbUser.localId,
      email: fbUser.email || '',
      emailVerified: Boolean(fbUser.emailVerified),
      displayName: fbUser.displayName || '',
      photoUrl: fbUser.photoUrl || '',
    };
  } catch {
    return null;
  }
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/images/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeWebsiteUrl(url: string): boolean {
  if (!url) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createNotification(params: {
  userId: number;
  actorId: number | null;
  type: string;
  repoId?: number | null;
  title: string;
  body?: string;
  link?: string;
  metadata?: Record<string, unknown>;
}): void {
  if (params.actorId && params.userId === params.actorId) return;
  const info = db
    .prepare(
      `INSERT INTO notifications (user_id, actor_id, type, repo_id, title, body, link, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      params.userId,
      params.actorId,
      params.type,
      params.repoId ?? null,
      params.title,
      params.body ?? '',
      params.link ?? '',
      JSON.stringify(params.metadata ?? {})
    );

  const row = db
    .prepare(
      `SELECT n.*, u.username as actor_username, u.avatar_url as actor_avatar
       FROM notifications n
       LEFT JOIN users u ON u.id = n.actor_id
       WHERE n.id = ?`
    )
    .get(info.lastInsertRowid);

  if (row) {
    pushNotificationToUser(params.userId, row);
  }
}

function notifyMentions(
  text: string,
  actorId: number,
  actorUsername: string,
  repoId: number,
  contextTitle: string,
  link: string
): void {
  const matches = new Set<string>();
  const regex = /@([a-zA-Z0-9_-]{2,30})/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    matches.add(m[1].toLowerCase());
  }
  for (const mentioned of matches) {
    const targetUser = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ?')
      .get(mentioned) as { id: number } | undefined;
    if (targetUser && targetUser.id !== actorId) {
      createNotification({
        userId: targetUser.id,
        actorId,
        type: 'mention',
        repoId,
        title: `@${actorUsername} mentioned you in ${contextTitle}`,
        body: text.slice(0, 140),
        link,
      });
    }
  }
}

function logActivity(
  repoId: number,
  actorId: number | null,
  action: string,
  targetType: string,
  targetName: string,
  details = ''
): void {
  db.prepare(
    `INSERT INTO activity_logs (repo_id, actor_id, action, target_type, target_name, details)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(repoId, actorId, action, targetType, targetName, details);
}

function logAdminAction(
  adminUsername: string,
  action: string,
  target: string,
  details = ''
): void {
  db.prepare(
    `INSERT INTO admin_logs (admin_username, action, target, details)
     VALUES (?, ?, ?, ?)`
  ).run(adminUsername, action, target.slice(0, 160), details.slice(0, 400));
}

interface RepoRow {
  id: number;
  owner_id: number;
  owner_username: string;
  owner_avatar: string;
  owner_firebase_uid: string | null;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  default_branch: string;
  language: string;
  topics: string;
  forked_from_id: number | null;
  stars_count: number;
  forks_count: number;
  created_at: string;
  updated_at: string;
}

function resolveRepoAccess(owner: string, repoName: string, userId: number | null) {
  const repo = db
    .prepare(
      `SELECT r.*, u.username as owner_username, u.avatar_url as owner_avatar, u.firebase_uid as owner_firebase_uid
       FROM repositories r
       JOIN users u ON u.id = r.owner_id
       WHERE LOWER(u.username) = LOWER(?) AND LOWER(r.name) = LOWER(?)`
    )
    .get(owner, repoName) as RepoRow | undefined;

  if (!repo) return null;

  const isOwner = userId !== null && repo.owner_id === userId;
  let collabRole: 'read' | 'write' | 'admin' | null = null;
  if (userId !== null && !isOwner) {
    const collab = db
      .prepare(`SELECT role FROM collaborators WHERE repo_id = ? AND user_id = ? AND status = 'accepted'`)
      .get(repo.id, userId) as { role: 'read' | 'write' | 'admin' } | undefined;
    collabRole = collab ? collab.role : null;
  }

  const canRead = repo.visibility === 'public' || isOwner || collabRole !== null;
  const canWrite = isOwner || collabRole === 'write' || collabRole === 'admin';
  const canAdmin = isOwner || collabRole === 'admin';

  return { repo, isOwner, collabRole, canRead, canWrite, canAdmin };
}

function computeFileDiffSummary(
  prevFiles: Array<{ path: string; content: string }>,
  nextFiles: Array<{ path: string; content: string }>
): string {
  const prevMap = new Map(prevFiles.map((f) => [f.path, f.content]));
  const nextMap = new Map(nextFiles.map((f) => [f.path, f.content]));
  let added = 0;
  let removed = 0;
  let changedFiles = 0;

  for (const [p, content] of nextMap) {
    const oldContent = prevMap.get(p);
    if (oldContent === undefined) {
      added += content.split('\n').length;
      changedFiles++;
    } else if (oldContent !== content) {
      const oldLines = oldContent.split('\n').length;
      const newLines = content.split('\n').length;
      if (newLines >= oldLines) added += newLines - oldLines + 1;
      else removed += oldLines - newLines + 1;
      changedFiles++;
    }
  }
  for (const [p, oldContent] of prevMap) {
    if (!nextMap.has(p)) {
      removed += oldContent.split('\n').length;
      changedFiles++;
    }
  }

  if (changedFiles === 0) return 'No file changes';
  return `+${added} -${removed} across ${changedFiles} file${changedFiles === 1 ? '' : 's'}`;
}

export function createApiRouter(): Router {
  const router = Router();

  // --- AUTH ---
  router.get('/auth/me', (req: AuthedRequest, res: Response) => {
    res.json({ user: req.user ?? null });
  });

  router.post('/auth/register', (req: Request, res: Response) => {
    const { username, password, displayName } = req.body as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const cleanUser = (username || '').trim();
    if (!/^[a-zA-Z0-9_-]{2,30}$/.test(cleanUser)) {
      res.status(400).json({
        error: 'Username must be 2–30 characters using letters, numbers, hyphens, or underscores.',
      });
      return;
    }
    if (!password || password.length < 4) {
      res.status(400).json({ error: 'Password must be at least 4 characters.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
      .get(cleanUser);
    if (existing) {
      res.status(409).json({ error: 'That username is already taken.' });
      return;
    }

    const hash = hashPassword(password);
    const banner = '/src/assets/images/banner_slate_grid_1796336692483.jpg';
    const dName = (displayName || cleanUser).trim().slice(0, 50) || cleanUser;

    const info = db
      .prepare(
        `INSERT INTO users (username, display_name, password_hash, avatar_url, banner_url, bio)
         VALUES (?, ?, ?, '', ?, ?)`
      )
      .run(cleanUser, dName, hash, banner, 'Developer on gitpixel.');

    const userId = info.lastInsertRowid as number;
    const token = createSession(userId);
    setSessionCookie(req, res, token);

    const row = db
      .prepare(`SELECT ${USER_PUBLIC_SELECT} FROM users WHERE id = ?`)
      .get(userId) as RawUserRow;

    res.status(201).json({ user: formatAuthUser(row) });
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    const { username, password } = req.body as { username?: string; password?: string };
    const cleanUser = (username || '').trim();
    if (!cleanUser || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
      .get(cleanUser) as (RawUserRow & { password_hash: string }) | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (row.is_banned && !isRootAdminUsername(row.username)) {
      res.status(403).json({ error: 'This account has been suspended by an administrator.' });
      return;
    }

    const token = createSession(row.id);
    setSessionCookie(req, res, token);
    res.json({ user: formatAuthUser(row) });
  });

  router.post('/auth/firebase', async (req: Request, res: Response) => {
    const { idToken } = req.body as { idToken?: string };
    const fbUser = await verifyFirebaseIdToken(String(idToken || ''));
    if (!fbUser) {
      res.status(401).json({ error: 'Invalid or unverified Google Firebase token.' });
      return;
    }

    let row = db
      .prepare(`SELECT ${USER_PUBLIC_SELECT} FROM users WHERE firebase_uid = ?`)
      .get(fbUser.uid) as RawUserRow | undefined;

    if (!row) {
      const emailPrefix = (fbUser.email.split('@')[0] || fbUser.displayName || 'dev')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_')
        .slice(0, 22);
      const baseUsername = emailPrefix.length >= 2 ? emailPrefix : `dev_${emailPrefix}`;
      let candidate = baseUsername;
      let suffix = 1;
      while (db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(candidate)) {
        candidate = `${baseUsername.slice(0, 24)}_${suffix}`;
        suffix++;
      }

      const randomPass = crypto.randomBytes(24).toString('hex');
      const hash = hashPassword(randomPass);
      const banner = '/src/assets/images/banner_slate_grid_1796336692483.jpg';
      const dName = (fbUser.displayName || candidate).trim().slice(0, 50) || candidate;

      const info = db
        .prepare(
          `INSERT INTO users (username, display_name, password_hash, avatar_url, banner_url, bio, firebase_uid)
           VALUES (?, ?, ?, '', ?, ?, ?)`
        )
        .run(candidate, dName, hash, banner, 'Developer on gitpixel.', fbUser.uid);

      row = db
        .prepare(`SELECT ${USER_PUBLIC_SELECT} FROM users WHERE id = ?`)
        .get(info.lastInsertRowid) as RawUserRow;
    }

    if (row.is_banned && !isRootAdminUsername(row.username)) {
      res.status(403).json({ error: 'This account has been suspended by an administrator.' });
      return;
    }

    const token = createSession(Number(row.id));
    setSessionCookie(req, res, token);
    res.json({ user: formatAuthUser(row) });
  });

  router.post('/auth/firebase-link', requireAuth, async (req: AuthedRequest, res: Response) => {
    const { idToken } = req.body as { idToken?: string };
    const fbUser = await verifyFirebaseIdToken(String(idToken || ''));
    if (!fbUser) {
      res.status(401).json({ error: 'Invalid or unverified Google Firebase token.' });
      return;
    }

    const conflict = db
      .prepare('SELECT id FROM users WHERE firebase_uid = ? AND id != ?')
      .get(fbUser.uid, req.user!.id);
    if (conflict) {
      res.status(409).json({
        error: 'That Google account is already linked to another gitpixel account.',
      });
      return;
    }

    db.prepare('UPDATE users SET firebase_uid = ? WHERE id = ?').run(fbUser.uid, req.user!.id);
    const updated = db
      .prepare(`SELECT ${USER_PUBLIC_SELECT} FROM users WHERE id = ?`)
      .get(req.user!.id) as RawUserRow;
    res.json({ user: formatAuthUser(updated) });
  });

  router.post('/auth/logout', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[SESSION_COOKIE_NAME];
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // --- USERS & PROFILES ---
  router.get('/users/search', (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim().replace(/^@+/, '');
    const users = (
      q
        ? db
            .prepare(
              `SELECT id, username, display_name, banner_url, bio,
                      COALESCE(headline, '') as headline,
                      COALESCE(skills, '[]') as skills,
                      COALESCE(status_text, '') as status_text,
                      location, website,
                      COALESCE(is_admin, 0) as is_admin,
                      created_at,
                      (SELECT COUNT(*) FROM follows f WHERE f.following_id = users.id) as followers_count
               FROM users
               WHERE COALESCE(is_banned, 0) = 0
                 AND (LOWER(username) LIKE LOWER(?) OR LOWER(display_name) LIKE LOWER(?) OR LOWER(bio) LIKE LOWER(?) OR LOWER(COALESCE(headline, '')) LIKE LOWER(?) OR LOWER(COALESCE(skills, '')) LIKE LOWER(?))
               ORDER BY followers_count DESC, username ASC
               LIMIT 20`
            )
            .all(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`)
        : db
            .prepare(
              `SELECT id, username, display_name, banner_url, bio,
                      COALESCE(headline, '') as headline,
                      COALESCE(skills, '[]') as skills,
                      COALESCE(status_text, '') as status_text,
                      location, website,
                      COALESCE(is_admin, 0) as is_admin,
                      created_at,
                      (SELECT COUNT(*) FROM follows f WHERE f.following_id = users.id) as followers_count
               FROM users
               WHERE COALESCE(is_banned, 0) = 0
               ORDER BY created_at DESC
               LIMIT 20`
            )
            .all()
    ) as Array<Record<string, unknown>>;

    const viewerId = req.user?.id ?? -1;
    const repoStmt = db.prepare(
      `SELECT r.*, u.username as owner_username,
              EXISTS(SELECT 1 FROM stars s WHERE s.repo_id = r.id AND s.user_id = ?) as is_starred,
              EXISTS(SELECT 1 FROM bookmarks b WHERE b.repo_id = r.id AND b.user_id = ?) as is_bookmarked
       FROM repositories r
       JOIN users u ON u.id = r.owner_id
       WHERE r.owner_id = ? AND r.visibility = 'public'
       ORDER BY r.updated_at DESC`
    );
    const followStmt = db.prepare(
      `SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?`
    );

    const enriched = users.map((u) => {
      const uname = String(u.username || '');
      const isRoot = isRootAdminUsername(uname);
      return {
        ...u,
        skills: parseSkillsJson(u.skills),
        is_root_admin: isRoot,
        is_admin: isRoot || Boolean(u.is_admin),
        is_following: req.user ? Boolean(followStmt.get(req.user.id, u.id as number)) : false,
        repositories: repoStmt.all(viewerId, viewerId, u.id as number),
      };
    });

    res.json({ users: enriched });
  });

  router.get('/users/:username', (req: AuthedRequest, res: Response) => {
    const row = db
      .prepare(
        `SELECT ${USER_PUBLIC_SELECT}
         FROM users WHERE LOWER(username) = LOWER(?)`
      )
      .get(req.params.username) as RawUserRow | undefined;

    if (!row) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const profile = formatAuthUser(row);
    const userId = profile.id;
    const isSelf = req.user?.id === userId;
    const isRoot = isRootAdminUsername(profile.username);

    const followersCount = (
      db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(userId) as {
        c: number;
      }
    ).c;
    const followingCount = (
      db.prepare('SELECT COUNT(*) as c FROM follows WHERE follower_id = ?').get(userId) as {
        c: number;
      }
    ).c;

    const isFollowing = req.user
      ? Boolean(
          db
            .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?')
            .get(req.user.id, userId)
        )
      : false;

    const repositories = db
      .prepare(
        `SELECT r.*, u.username as owner_username
         FROM repositories r
         JOIN users u ON u.id = r.owner_id
         WHERE r.owner_id = ? AND (r.visibility = 'public' OR ? = 1)
         ORDER BY r.updated_at DESC`
      )
      .all(userId, isSelf ? 1 : 0);

    const starredRepositories = db
      .prepare(
        `SELECT r.*, u.username as owner_username
         FROM stars s
         JOIN repositories r ON r.id = s.repo_id
         JOIN users u ON u.id = r.owner_id
         WHERE s.user_id = ? AND (r.visibility = 'public' OR r.owner_id = ?)
         ORDER BY s.created_at DESC`
      )
      .all(userId, req.user?.id ?? -1);

    const bookmarkedRepositories = isSelf
      ? db
          .prepare(
            `SELECT r.*, u.username as owner_username
             FROM bookmarks b
             JOIN repositories r ON r.id = b.repo_id
             JOIN users u ON u.id = r.owner_id
             WHERE b.user_id = ?
             ORDER BY b.created_at DESC`
          )
          .all(userId)
      : [];

    const followers = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.bio,
                COALESCE(u.headline, '') as headline,
                COALESCE(u.avatar_url, '') as avatar_url
         FROM follows f JOIN users u ON u.id = f.follower_id
         WHERE f.following_id = ?`
      )
      .all(userId);

    const following = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.bio,
                COALESCE(u.headline, '') as headline,
                COALESCE(u.avatar_url, '') as avatar_url
         FROM follows f JOIN users u ON u.id = f.following_id
         WHERE f.follower_id = ?`
      )
      .all(userId);

    res.json({
      profile: {
        ...profile,
        skills: parseSkillsJson(profile.skills),
        is_root_admin: isRoot,
        is_admin: isRoot || Boolean(profile.is_admin),
        is_banned: isRoot ? false : Boolean(profile.is_banned),
        followersCount,
        followingCount,
        isFollowing,
        isSelf,
      },
      repositories,
      starredRepositories,
      bookmarkedRepositories,
      followers,
      following,
    });
  });

  router.patch('/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const {
      display_name,
      bio,
      headline,
      skills,
      status_text,
      location,
      website,
      banner_url,
      avatar_url,
      theme,
    } = req.body as {
      display_name?: string;
      bio?: string;
      headline?: string;
      skills?: string[] | string;
      status_text?: string;
      location?: string;
      website?: string;
      banner_url?: string;
      avatar_url?: string;
      theme?: string;
    };

    if (banner_url !== undefined && !isSafeImageUrl(banner_url)) {
      res.status(400).json({ error: 'Invalid banner image URL.' });
      return;
    }
    if (avatar_url !== undefined && avatar_url !== '' && !isSafeImageUrl(avatar_url)) {
      res.status(400).json({ error: 'Invalid avatar image URL.' });
      return;
    }
    if (website !== undefined && !isSafeWebsiteUrl(website)) {
      res.status(400).json({ error: 'Website URL must use https:// or http://.' });
      return;
    }
    if (theme !== undefined && theme !== 'light' && theme !== 'dark') {
      res.status(400).json({ error: 'Theme must be light or dark.' });
      return;
    }

    const cleanSkillsJson =
      skills !== undefined ? JSON.stringify(parseSkillsJson(skills)) : null;

    db.prepare(
      `UPDATE users
       SET display_name = COALESCE(?, display_name),
           bio = COALESCE(?, bio),
           headline = COALESCE(?, headline),
           skills = COALESCE(?, skills),
           status_text = COALESCE(?, status_text),
           location = COALESCE(?, location),
           website = COALESCE(?, website),
           banner_url = COALESCE(?, banner_url),
           avatar_url = COALESCE(?, avatar_url),
           theme = COALESCE(?, theme)
       WHERE id = ?`
    ).run(
      display_name !== undefined ? display_name.trim().slice(0, 60) : null,
      bio !== undefined ? bio.trim().slice(0, 300) : null,
      headline !== undefined ? headline.trim().slice(0, 100) : null,
      cleanSkillsJson,
      status_text !== undefined ? status_text.trim().slice(0, 80) : null,
      location !== undefined ? location.trim().slice(0, 80) : null,
      website !== undefined ? website.trim().slice(0, 120) : null,
      banner_url !== undefined ? banner_url : null,
      avatar_url !== undefined ? avatar_url : null,
      theme !== undefined ? theme : null,
      userId
    );

    const updated = db
      .prepare(`SELECT ${USER_PUBLIC_SELECT} FROM users WHERE id = ?`)
      .get(userId) as RawUserRow;
    res.json({ user: formatAuthUser(updated) });
  });

  router.post('/users/me/password', requireAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.user!.id;
    const { currentPassword = '', newPassword = '' } = req.body as {
      currentPassword?: string;
      newPassword?: string;
    };

    if (!newPassword || newPassword.length < 4) {
      res.status(400).json({ error: 'New password must be at least 4 characters.' });
      return;
    }

    const row = db
      .prepare('SELECT password_hash, firebase_uid FROM users WHERE id = ?')
      .get(userId) as { password_hash: string; firebase_uid: string | null } | undefined;
    if (!row) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    // Require currentPassword verification unless account hasn't supplied one and was created via Google
    if (currentPassword || !row.firebase_uid) {
      if (!verifyPassword(currentPassword, row.password_hash)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      userId
    );
    res.json({ ok: true });
  });

  router.post('/users/:username/follow', requireAuth, (req: AuthedRequest, res: Response) => {
    const target = db
      .prepare('SELECT id, username FROM users WHERE LOWER(username) = LOWER(?)')
      .get(req.params.username) as { id: number; username: string } | undefined;

    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === req.user!.id) {
      res.status(400).json({ error: 'You cannot follow yourself.' });
      return;
    }

    const exists = db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?')
      .get(req.user!.id, target.id);

    if (exists) {
      db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(
        req.user!.id,
        target.id
      );
      res.json({ following: false });
    } else {
      db.prepare('INSERT INTO follows (follower_id, following_id) VALUES (?, ?)').run(
        req.user!.id,
        target.id
      );
      createNotification({
        userId: target.id,
        actorId: req.user!.id,
        type: 'follow',
        title: `@${req.user!.username} started following you`,
        link: `/profile/${req.user!.username}`,
      });
      res.json({ following: true });
    }
  });

  // --- DISCOVERY & SEARCH ---
  router.get('/templates', (_req: Request, res: Response) => {
    const list = Object.entries(REPO_TEMPLATES).map(([id, t]) => ({
      id,
      label: t.label,
      language: t.language,
      fileCount: t.files.length,
    }));
    res.json({ templates: list });
  });

  router.get('/discover', (req: AuthedRequest, res: Response) => {
    const currentUserId = req.user?.id ?? -1;

    const featuredRepos = db
      .prepare(
        `SELECT r.*, u.username as owner_username,
                EXISTS(SELECT 1 FROM stars s WHERE s.repo_id = r.id AND s.user_id = ?) as is_starred,
                EXISTS(SELECT 1 FROM bookmarks b WHERE b.repo_id = r.id AND b.user_id = ?) as is_bookmarked
         FROM repositories r
         JOIN users u ON u.id = r.owner_id
         WHERE r.visibility = 'public' AND COALESCE(r.is_featured, 0) = 1
         ORDER BY r.updated_at DESC
         LIMIT 6`
      )
      .all(currentUserId, currentUserId);

    const trendingRepos = db
      .prepare(
        `SELECT r.*, u.username as owner_username,
                EXISTS(SELECT 1 FROM stars s WHERE s.repo_id = r.id AND s.user_id = ?) as is_starred,
                EXISTS(SELECT 1 FROM bookmarks b WHERE b.repo_id = r.id AND b.user_id = ?) as is_bookmarked
         FROM repositories r
         JOIN users u ON u.id = r.owner_id
         WHERE r.visibility = 'public'
         ORDER BY (r.stars_count * 2 + r.forks_count * 3) DESC, r.updated_at DESC
         LIMIT 8`
      )
      .all(currentUserId, currentUserId);

    const recentRepos = db
      .prepare(
        `SELECT r.*, u.username as owner_username,
                EXISTS(SELECT 1 FROM stars s WHERE s.repo_id = r.id AND s.user_id = ?) as is_starred,
                EXISTS(SELECT 1 FROM bookmarks b WHERE b.repo_id = r.id AND b.user_id = ?) as is_bookmarked
         FROM repositories r
         JOIN users u ON u.id = r.owner_id
         WHERE r.visibility = 'public'
         ORDER BY r.updated_at DESC
         LIMIT 8`
      )
      .all(currentUserId, currentUserId);

    const developersRaw = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.banner_url, u.bio,
                COALESCE(u.headline, '') as headline,
                COALESCE(u.skills, '[]') as skills,
                COALESCE(u.status_text, '') as status_text,
                u.location,
                COALESCE(u.is_admin, 0) as is_admin,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) as followers_count,
                (SELECT COUNT(*) FROM repositories r WHERE r.owner_id = u.id AND r.visibility = 'public') as repos_count,
                EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) as is_following
         FROM users u
         WHERE COALESCE(u.is_banned, 0) = 0
         ORDER BY followers_count DESC, repos_count DESC
         LIMIT 12`
      )
      .all(currentUserId) as Array<Record<string, unknown>>;

    const developers = developersRaw.map((d) => {
      const uname = String(d.username || '');
      const isRoot = isRootAdminUsername(uname);
      return {
        ...d,
        skills: parseSkillsJson(d.skills),
        is_root_admin: isRoot,
        is_admin: isRoot || Boolean(d.is_admin),
      };
    });

    const stats = {
      publicRepos: (
        db.prepare(`SELECT COUNT(*) as c FROM repositories WHERE visibility = 'public'`).get() as {
          c: number;
        }
      ).c,
      developers: (
        db.prepare(`SELECT COUNT(*) as c FROM users WHERE COALESCE(is_banned, 0) = 0`).get() as {
          c: number;
        }
      ).c,
      commits: (db.prepare(`SELECT COUNT(*) as c FROM commits`).get() as { c: number }).c,
    };

    res.json({
      featuredRepos,
      trendingRepos,
      recentRepos,
      developers,
      stats,
    });
  });

  router.get('/repos/search', (req: AuthedRequest, res: Response) => {
    const q = String(req.query.q || '').trim();
    const language = String(req.query.language || '').trim();
    const topic = String(req.query.topic || '').trim();
    const sort = String(req.query.sort || 'popular');
    const currentUserId = req.user?.id ?? -1;

    const conditions: string[] = [
      `(r.visibility = 'public' OR r.owner_id = ? OR EXISTS(SELECT 1 FROM collaborators c WHERE c.repo_id = r.id AND c.user_id = ? AND c.status = 'accepted'))`,
    ];
    const params: unknown[] = [currentUserId, currentUserId];

    if (q) {
      conditions.push(
        `(LOWER(r.name) LIKE LOWER(?) OR LOWER(r.description) LIKE LOWER(?) OR LOWER(u.username) LIKE LOWER(?) OR LOWER(r.topics) LIKE LOWER(?))`
      );
      params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    if (language && language !== 'All') {
      conditions.push(`LOWER(r.language) = LOWER(?)`);
      params.push(language);
    }
    if (topic && topic !== 'All') {
      conditions.push(`LOWER(r.topics) LIKE LOWER(?)`);
      params.push(`%"${topic}"%`);
    }

    let orderBy = 'r.stars_count DESC, r.updated_at DESC';
    if (sort === 'updated') orderBy = 'r.updated_at DESC';
    else if (sort === 'forks') orderBy = 'r.forks_count DESC, r.stars_count DESC';
    else if (sort === 'trending')
      orderBy = '(r.stars_count + r.forks_count * 2) DESC, r.updated_at DESC';

    const sql = `
      SELECT r.*, u.username as owner_username, u.avatar_url as owner_avatar,
             EXISTS(SELECT 1 FROM stars s WHERE s.repo_id = r.id AND s.user_id = ?) as is_starred,
             EXISTS(SELECT 1 FROM bookmarks b WHERE b.repo_id = r.id AND b.user_id = ?) as is_bookmarked
      FROM repositories r
      JOIN users u ON u.id = r.owner_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT 50
    `;

    const rows = db.prepare(sql).all(currentUserId, currentUserId, ...params);
    res.json({ repositories: rows });
  });

  // --- REPOSITORY CRUD ---
  router.post('/repos', requireAuth, (req: AuthedRequest, res: Response) => {
    const {
      name,
      description = '',
      visibility = 'public',
      template = 'web',
      language,
      topics = [],
    } = req.body as {
      name?: string;
      description?: string;
      visibility?: 'public' | 'private';
      template?: string;
      language?: string;
      topics?: string[];
    };

    const cleanName = (name || '')
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9._-]/g, '');

    if (!cleanName || cleanName.length < 2 || cleanName.length > 60) {
      res.status(400).json({
        error: 'Repository name must be 2–60 characters (letters, numbers, dots, hyphens, underscores).',
      });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM repositories WHERE owner_id = ? AND LOWER(name) = LOWER(?)')
      .get(req.user!.id, cleanName);
    if (exists) {
      res.status(409).json({ error: 'You already have a repository with that name.' });
      return;
    }

    const tpl = REPO_TEMPLATES[template] || REPO_TEMPLATES.web;
    const resolvedLang = language?.trim() || tpl.language;
    const cleanTopics = Array.isArray(topics)
      ? topics
          .map((t) => String(t).trim())
          .filter(Boolean)
          .slice(0, 8)
      : [];

    const info = db
      .prepare(
        `INSERT INTO repositories (owner_id, name, description, visibility, default_branch, language, topics)
         VALUES (?, ?, ?, ?, 'main', ?, ?)`
      )
      .run(
        req.user!.id,
        cleanName,
        description.trim().slice(0, 300),
        visibility === 'private' ? 'private' : 'public',
        resolvedLang,
        JSON.stringify(cleanTopics)
      );

    const repoId = info.lastInsertRowid as number;
    db.prepare(`INSERT INTO branches (repo_id, name, created_from) VALUES (?, 'main', 'main')`).run(
      repoId
    );

    const insertFile = db.prepare(
      `INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by)
       VALUES (?, 'main', ?, ?, ?, ?)`
    );
    for (const f of tpl.files) {
      insertFile.run(repoId, f.path, f.content, f.language, req.user!.id);
    }

    const hash = crypto.createHash('sha1').update(`${repoId}-${Date.now()}`).digest('hex').slice(0, 7);
    db.prepare(
      `INSERT INTO commits (repo_id, branch_name, hash, message, author_id, snapshot_json, diff_summary)
       VALUES (?, 'main', ?, 'Initial commit', ?, ?, ?)`
    ).run(
      repoId,
      hash,
      req.user!.id,
      JSON.stringify(tpl.files),
      `+${tpl.files.reduce((a, f) => a + f.content.split('\n').length, 0)} -0 across ${tpl.files.length} files`
    );

    logActivity(repoId, req.user!.id, 'created', 'repository', cleanName, `Initialized with ${tpl.label}`);

    res.status(201).json({
      owner: req.user!.username,
      name: cleanName,
      id: repoId,
    });
  });

  router.get('/repos/:owner/:name', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const { repo, isOwner, collabRole, canWrite, canAdmin } = access;
    const branches = db
      .prepare('SELECT id, name, created_from, created_at FROM branches WHERE repo_id = ? ORDER BY id ASC')
      .all(repo.id);

    const collaborators = db
      .prepare(
        `SELECT c.id, c.user_id, c.role, c.status, c.created_at, u.username, u.display_name, u.avatar_url, u.firebase_uid
         FROM collaborators c
         JOIN users u ON u.id = c.user_id
         WHERE c.repo_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(repo.id) as Array<{ firebase_uid?: string | null; status: string }>;

    const collaboratorFirebaseUids = collaborators
      .filter((c) => c.status === 'accepted' && c.firebase_uid)
      .map((c) => c.firebase_uid as string);

    const isStarred = req.user
      ? Boolean(db.prepare('SELECT 1 FROM stars WHERE user_id = ? AND repo_id = ?').get(req.user.id, repo.id))
      : false;
    const isBookmarked = req.user
      ? Boolean(
          db.prepare('SELECT 1 FROM bookmarks WHERE user_id = ? AND repo_id = ?').get(req.user.id, repo.id)
        )
      : false;

    const forkedFrom = repo.forked_from_id
      ? db
          .prepare(
            `SELECT r.name, u.username as owner_username
             FROM repositories r JOIN users u ON u.id = r.owner_id
             WHERE r.id = ?`
          )
          .get(repo.forked_from_id)
      : null;

    res.json({
      repo: {
        ...repo,
        topics: JSON.parse(repo.topics || '[]'),
        collaborator_firebase_uids: collaboratorFirebaseUids,
        is_starred: isStarred,
        is_bookmarked: isBookmarked,
        forked_from: forkedFrom,
      },
      permissions: { isOwner, collabRole, canRead: true, canWrite, canAdmin },
      branches,
      collaborators,
    });
  });

  router.patch('/repos/:owner/:name', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canAdmin) {
      res.status(403).json({ error: 'Only repository owners or admins can update settings.' });
      return;
    }

    const { repo } = access;
    const { name, description, visibility, language, topics } = req.body as {
      name?: string;
      description?: string;
      visibility?: 'public' | 'private';
      language?: string;
      topics?: string[];
    };

    let nextName = repo.name;
    if (name !== undefined && name.trim() !== repo.name) {
      const cleanName = name
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9._-]/g, '');
      if (!cleanName || cleanName.length < 2) {
        res.status(400).json({ error: 'Invalid repository name.' });
        return;
      }
      const conflict = db
        .prepare('SELECT id FROM repositories WHERE owner_id = ? AND LOWER(name) = LOWER(?) AND id != ?')
        .get(repo.owner_id, cleanName, repo.id);
      if (conflict) {
        res.status(409).json({ error: 'Another repository already uses that name.' });
        return;
      }
      nextName = cleanName;
    }

    const nextVisibility =
      visibility === 'public' || visibility === 'private' ? visibility : repo.visibility;

    db.prepare(
      `UPDATE repositories
       SET name = ?,
           description = COALESCE(?, description),
           visibility = ?,
           language = COALESCE(?, language),
           topics = COALESCE(?, topics),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextName,
      description !== undefined ? description.trim().slice(0, 300) : null,
      nextVisibility,
      language !== undefined ? language.trim().slice(0, 40) : null,
      topics !== undefined ? JSON.stringify(topics.slice(0, 8)) : null,
      repo.id
    );

    if (visibility && visibility !== repo.visibility) {
      logActivity(
        repo.id,
        req.user!.id,
        visibility === 'public' ? 'published' : 'made private',
        'repository',
        nextName,
        `Visibility set to ${visibility}`
      );
    } else {
      logActivity(repo.id, req.user!.id, 'updated', 'settings', nextName, 'Updated repository settings');
    }

    res.json({ name: nextName, visibility: nextVisibility });
  });

  router.delete('/repos/:owner/:name', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.isOwner) {
      res.status(403).json({ error: 'Only the repository owner can delete this repository.' });
      return;
    }
    db.prepare('DELETE FROM repositories WHERE id = ?').run(access.repo.id);
    res.json({ ok: true });
  });

  // --- STAR / BOOKMARK / FORK ---
  router.post('/repos/:owner/:name/star', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const { repo } = access;
    const exists = db
      .prepare('SELECT 1 FROM stars WHERE user_id = ? AND repo_id = ?')
      .get(req.user!.id, repo.id);

    if (exists) {
      db.prepare('DELETE FROM stars WHERE user_id = ? AND repo_id = ?').run(req.user!.id, repo.id);
      db.prepare('UPDATE repositories SET stars_count = MAX(0, stars_count - 1) WHERE id = ?').run(
        repo.id
      );
    } else {
      db.prepare('INSERT INTO stars (user_id, repo_id) VALUES (?, ?)').run(req.user!.id, repo.id);
      db.prepare('UPDATE repositories SET stars_count = stars_count + 1 WHERE id = ?').run(repo.id);
      logActivity(repo.id, req.user!.id, 'starred', 'repository', repo.name);
      createNotification({
        userId: repo.owner_id,
        actorId: req.user!.id,
        type: 'star',
        repoId: repo.id,
        title: `@${req.user!.username} starred ${repo.owner_username}/${repo.name}`,
        link: `/repo/${repo.owner_username}/${repo.name}`,
      });
    }

    const updated = db
      .prepare('SELECT stars_count FROM repositories WHERE id = ?')
      .get(repo.id) as { stars_count: number };
    res.json({ starred: !exists, stars_count: updated.stars_count });
  });

  router.post('/repos/:owner/:name/bookmark', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const exists = db
      .prepare('SELECT 1 FROM bookmarks WHERE user_id = ? AND repo_id = ?')
      .get(req.user!.id, access.repo.id);

    if (exists) {
      db.prepare('DELETE FROM bookmarks WHERE user_id = ? AND repo_id = ?').run(
        req.user!.id,
        access.repo.id
      );
    } else {
      db.prepare('INSERT INTO bookmarks (user_id, repo_id) VALUES (?, ?)').run(
        req.user!.id,
        access.repo.id
      );
    }
    res.json({ bookmarked: !exists });
  });

  router.post('/repos/:owner/:name/fork', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const { repo } = access;

    let forkName = repo.name;
    let suffix = 1;
    while (
      db
        .prepare('SELECT id FROM repositories WHERE owner_id = ? AND LOWER(name) = LOWER(?)')
        .get(req.user!.id, forkName)
    ) {
      forkName = `${repo.name}-fork${suffix === 1 ? '' : `-${suffix}`}`;
      suffix++;
    }

    const info = db
      .prepare(
        `INSERT INTO repositories (owner_id, name, description, visibility, default_branch, language, topics, forked_from_id)
         VALUES (?, ?, ?, 'public', ?, ?, ?, ?)`
      )
      .run(
        req.user!.id,
        forkName,
        repo.description,
        repo.default_branch,
        repo.language,
        repo.topics,
        repo.id
      );

    const newRepoId = info.lastInsertRowid as number;
    const branches = db
      .prepare('SELECT name, created_from FROM branches WHERE repo_id = ?')
      .all(repo.id) as Array<{ name: string; created_from: string }>;
    const insertBranch = db.prepare(
      'INSERT INTO branches (repo_id, name, created_from) VALUES (?, ?, ?)'
    );
    for (const b of branches) {
      insertBranch.run(newRepoId, b.name, b.created_from);
    }

    const files = db
      .prepare('SELECT branch_name, path, content, language FROM repo_files WHERE repo_id = ?')
      .all(repo.id) as Array<{ branch_name: string; path: string; content: string; language: string }>;
    const insertFile = db.prepare(
      'INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const f of files) {
      insertFile.run(newRepoId, f.branch_name, f.path, f.content, f.language, req.user!.id);
    }

    const defaultFiles = files.filter((f) => f.branch_name === repo.default_branch);
    const hash = crypto.createHash('sha1').update(`fork-${newRepoId}-${Date.now()}`).digest('hex').slice(0, 7);
    db.prepare(
      `INSERT INTO commits (repo_id, branch_name, hash, message, author_id, snapshot_json, diff_summary)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newRepoId,
      repo.default_branch,
      hash,
      `Forked from ${repo.owner_username}/${repo.name}`,
      req.user!.id,
      JSON.stringify(defaultFiles),
      `Forked ${defaultFiles.length} files`
    );

    db.prepare('UPDATE repositories SET forks_count = forks_count + 1 WHERE id = ?').run(repo.id);
    logActivity(repo.id, req.user!.id, 'forked', 'repository', `${req.user!.username}/${forkName}`);
    logActivity(
      newRepoId,
      req.user!.id,
      'forked',
      'repository',
      `${repo.owner_username}/${repo.name}`
    );

    createNotification({
      userId: repo.owner_id,
      actorId: req.user!.id,
      type: 'fork',
      repoId: repo.id,
      title: `@${req.user!.username} forked ${repo.owner_username}/${repo.name}`,
      link: `/repo/${req.user!.username}/${forkName}`,
    });

    res.status(201).json({ owner: req.user!.username, name: forkName });
  });

  // --- FILES & DOWNLOADS & EDITOR ACCESS GATE ---
  router.get('/repos/:owner/:name/files', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const mode = String(req.query.mode || 'overview');
    if (mode === 'editor' && !access.canWrite) {
      res.status(403).json({
        error: 'Only repository owners and authorized write collaborators can access the code editor.',
      });
      return;
    }

    const branch = String(req.query.branch || access.repo.default_branch);
    const rawFiles = db
      .prepare(
        `SELECT id, path, content, language, updated_at
         FROM repo_files
         WHERE repo_id = ? AND branch_name = ?
         ORDER BY path ASC`
      )
      .all(access.repo.id, branch) as Array<{
      id: number;
      path: string;
      content: string;
      language: string;
      updated_at: string;
    }>;

    // Protect source code in the code editor from unauthorized viewers;
    // non-write viewers still see file tree metadata + README markdown on Overview and can download files/ZIP.
    const files = access.canWrite
      ? rawFiles
      : rawFiles.map((f) => {
          const isMarkdown = f.path.toLowerCase().endsWith('.md');
          return {
            id: f.id,
            path: f.path,
            content: isMarkdown ? f.content : '',
            language: f.language,
            updated_at: f.updated_at,
            restricted: !isMarkdown,
          };
        });

    res.json({ branch, files, editorAllowed: access.canWrite });
  });

  router.get('/repos/:owner/:name/download/zip', async (req: AuthedRequest, res: Response) => {
    try {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
      if (!access || !access.canRead) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      const branch = String(req.query.branch || access.repo.default_branch);
      const files = db
        .prepare(
          `SELECT path, content
           FROM repo_files
           WHERE repo_id = ? AND branch_name = ?
           ORDER BY path ASC`
        )
        .all(access.repo.id, branch) as Array<{ path: string; content: string }>;

      const zip = new JSZip();
      for (const f of files) {
        const clean = f.path.replace(/^\/+/, '').replace(/\.\./g, '');
        if (clean) zip.file(clean, f.content ?? '');
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      const safeRepo = access.repo.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const safeBranch = branch.replace(/[^a-zA-Z0-9._-]/g, '_');

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${safeRepo}-${safeBranch}.zip"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Failed to package repository archive.' });
    }
  });

  router.get('/repos/:owner/:name/download/file', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const branch = String(req.query.branch || access.repo.default_branch);
    const reqPath = String(req.query.path || '').replace(/^\/+/, '').replace(/\.\./g, '').trim();
    if (!reqPath) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }
    const file = db
      .prepare('SELECT path, content FROM repo_files WHERE repo_id = ? AND branch_name = ? AND path = ?')
      .get(access.repo.id, branch, reqPath) as { path: string; content: string } | undefined;

    if (!file) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const baseName = (file.path.split('/').pop() || 'file.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(Buffer.from(file.content ?? '', 'utf8'));
  });

  router.put('/repos/:owner/:name/files', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required to edit files.' });
      return;
    }

    const {
      branch = access.repo.default_branch,
      path: rawPath,
      content = '',
      language: requestedLang,
      recordLog = false,
    } = req.body as {
      branch?: string;
      path?: string;
      content?: string;
      language?: string;
      recordLog?: boolean;
    };

    const cleanPath = (rawPath || '').replace(/^\/+/, '').replace(/\.\./g, '').trim();
    if (!cleanPath) {
      res.status(400).json({ error: 'File path is required.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, content FROM repo_files WHERE repo_id = ? AND branch_name = ? AND path = ?')
      .get(access.repo.id, branch, cleanPath) as { id: number; content: string } | undefined;

    const cleanRequestedLang =
      typeof requestedLang === 'string' && /^[a-z0-9_+#-]{1,30}$/i.test(requestedLang.trim())
        ? requestedLang.trim().toLowerCase()
        : '';
    const lang = cleanRequestedLang || inferLanguageFromPath(cleanPath);
    if (existing) {
      db.prepare(
        `UPDATE repo_files
         SET content = ?, language = ?, updated_at = datetime('now'), updated_by = ?
         WHERE id = ?`
      ).run(content, lang, req.user!.id, existing.id);
      if (recordLog && existing.content !== content) {
        const lineDelta = content.split('\n').length - existing.content.split('\n').length;
        const deltaStr = lineDelta === 0 ? 'modified lines' : lineDelta > 0 ? `+${lineDelta} lines` : `${lineDelta} lines`;
        logActivity(access.repo.id, req.user!.id, 'edited', 'file', cleanPath, `On ${branch} (${deltaStr})`);
      }
    } else {
      db.prepare(
        `INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(access.repo.id, branch, cleanPath, content, lang, req.user!.id);
      logActivity(access.repo.id, req.user!.id, 'created', 'file', cleanPath, `Added on ${branch}`);
      broadcastToRoom(`${access.repo.id}:${branch}`, {
        type: 'file:created',
        path: cleanPath,
        content,
        language: lang,
        username: req.user!.username,
      });
    }

    db.prepare(`UPDATE repositories SET updated_at = datetime('now') WHERE id = ?`).run(
      access.repo.id
    );

    res.json({ ok: true, path: cleanPath, language: lang });
  });

  router.post('/repos/:owner/:name/files/rename', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required.' });
      return;
    }

    const { branch = access.repo.default_branch, oldPath, newPath } = req.body as {
      branch?: string;
      oldPath?: string;
      newPath?: string;
    };

    const cleanOld = (oldPath || '').replace(/^\/+/, '').replace(/\.\./g, '').trim();
    const cleanNew = (newPath || '').replace(/^\/+/, '').replace(/\.\./g, '').trim();
    if (!cleanOld || !cleanNew) {
      res.status(400).json({ error: 'Both oldPath and newPath are required.' });
      return;
    }

    const conflict = db
      .prepare('SELECT id FROM repo_files WHERE repo_id = ? AND branch_name = ? AND path = ?')
      .get(access.repo.id, branch, cleanNew);
    if (conflict) {
      res.status(409).json({ error: 'A file already exists at the destination path.' });
      return;
    }

    const lang = inferLanguageFromPath(cleanNew);
    db.prepare(
      `UPDATE repo_files SET path = ?, language = ?, updated_at = datetime('now'), updated_by = ?
       WHERE repo_id = ? AND branch_name = ? AND path = ?`
    ).run(cleanNew, lang, req.user!.id, access.repo.id, branch, cleanOld);

    logActivity(access.repo.id, req.user!.id, 'renamed', 'file', `${cleanOld} -> ${cleanNew}`, `On ${branch}`);
    broadcastToRoom(`${access.repo.id}:${branch}`, {
      type: 'file:renamed',
      oldPath: cleanOld,
      newPath: cleanNew,
      language: lang,
      username: req.user!.username,
    });

    res.json({ ok: true, path: cleanNew, language: lang });
  });

  router.delete('/repos/:owner/:name/files', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required.' });
      return;
    }

    const branch = String(req.query.branch || access.repo.default_branch);
    const targetPath = String(req.query.path || '').replace(/^\/+/, '').trim();
    if (!targetPath) {
      res.status(400).json({ error: 'Path is required.' });
      return;
    }

    db.prepare(
      `DELETE FROM repo_files
       WHERE repo_id = ? AND branch_name = ? AND (path = ? OR path LIKE ?)`
    ).run(access.repo.id, branch, targetPath, `${targetPath}/%`);

    logActivity(access.repo.id, req.user!.id, 'deleted', 'file', targetPath, `Removed from ${branch}`);
    broadcastToRoom(`${access.repo.id}:${branch}`, {
      type: 'file:deleted',
      path: targetPath,
      username: req.user!.username,
    });

    res.json({ ok: true });
  });

  router.post('/repos/:owner/:name/files/batch', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required to import files.' });
      return;
    }

    const {
      branch = access.repo.default_branch,
      files: incomingFiles,
      sourceLabel,
    } = req.body as {
      branch?: string;
      files?: Array<{ path?: string; content?: string; language?: string }>;
      sourceLabel?: string;
    };

    if (!Array.isArray(incomingFiles) || incomingFiles.length === 0) {
      res.status(400).json({ error: 'At least one file is required.' });
      return;
    }

    const limited = incomingFiles.slice(0, 150);
    const selectExisting = db.prepare(
      'SELECT id FROM repo_files WHERE repo_id = ? AND branch_name = ? AND path = ?'
    );
    const updateExisting = db.prepare(
      `UPDATE repo_files
       SET content = ?, language = ?, updated_at = datetime('now'), updated_by = ?
       WHERE id = ?`
    );
    const insertNew = db.prepare(
      `INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    );

    const imported: Array<{ path: string; content: string; language: string }> = [];

    const tx = db.transaction(() => {
      for (const item of limited) {
        const cleanPath = String(item?.path || '')
          .replace(/\\/g, '/')
          .replace(/^\/+/, '')
          .replace(/\.\./g, '')
          .trim();
        if (!cleanPath || cleanPath.endsWith('/')) continue;

        const content = typeof item?.content === 'string' ? item.content : '';
        if (content.length > 1_000_000) continue;

        const requestedLang =
          typeof item?.language === 'string' && /^[a-z0-9_+#-]{1,30}$/i.test(item.language.trim())
            ? item.language.trim().toLowerCase()
            : '';
        const lang = requestedLang || inferLanguageFromPath(cleanPath);

        const existing = selectExisting.get(access.repo.id, branch, cleanPath) as
          | { id: number }
          | undefined;
        if (existing) {
          updateExisting.run(content, lang, req.user!.id, existing.id);
        } else {
          insertNew.run(access.repo.id, branch, cleanPath, content, lang, req.user!.id);
        }
        imported.push({ path: cleanPath, content, language: lang });
      }

      db.prepare(`UPDATE repositories SET updated_at = datetime('now') WHERE id = ?`).run(
        access.repo.id
      );
    });

    tx();

    if (imported.length === 0) {
      res.status(400).json({ error: 'No valid text/code files found to import.' });
      return;
    }

    const detail = sourceLabel
      ? `Imported ${imported.length} file(s) from ${String(sourceLabel).slice(0, 80)} on ${branch}`
      : `Imported ${imported.length} file(s) on ${branch}`;
    logActivity(
      access.repo.id,
      req.user!.id,
      'imported',
      'files',
      `${imported.length} files`,
      detail
    );
    broadcastToRoom(`${access.repo.id}:${branch}`, {
      type: 'files:reload',
      username: req.user!.username,
    });

    res.json({
      ok: true,
      count: imported.length,
      files: imported.map((f) => ({ path: f.path, language: f.language })),
    });
  });

  // --- BRANCHES & COMMITS ---
  router.post('/repos/:owner/:name/branches', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required to create branches.' });
      return;
    }

    const { name, sourceBranch = access.repo.default_branch } = req.body as {
      name?: string;
      sourceBranch?: string;
    };
    const cleanBranch = (name || '')
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9._/-]/g, '');
    if (!cleanBranch) {
      res.status(400).json({ error: 'Branch name is required.' });
      return;
    }

    const exists = db
      .prepare('SELECT id FROM branches WHERE repo_id = ? AND name = ?')
      .get(access.repo.id, cleanBranch);
    if (exists) {
      res.status(409).json({ error: 'Branch already exists.' });
      return;
    }

    db.prepare('INSERT INTO branches (repo_id, name, created_from) VALUES (?, ?, ?)').run(
      access.repo.id,
      cleanBranch,
      sourceBranch
    );

    const sourceFiles = db
      .prepare('SELECT path, content, language FROM repo_files WHERE repo_id = ? AND branch_name = ?')
      .all(access.repo.id, sourceBranch) as Array<{ path: string; content: string; language: string }>;

    const insertFile = db.prepare(
      `INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const f of sourceFiles) {
      insertFile.run(access.repo.id, cleanBranch, f.path, f.content, f.language, req.user!.id);
    }

    logActivity(
      access.repo.id,
      req.user!.id,
      'created',
      'branch',
      cleanBranch,
      `Branched from ${sourceBranch}`
    );

    res.status(201).json({ branch: { name: cleanBranch, created_from: sourceBranch } });
  });

  router.delete(
    '/repos/:owner/:name/branches/:branch',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canAdmin) {
        res.status(403).json({ error: 'Admin access required to delete branches.' });
        return;
      }
      if (req.params.branch === access.repo.default_branch) {
        res.status(400).json({ error: 'Cannot delete the default branch.' });
        return;
      }
      db.prepare('DELETE FROM branches WHERE repo_id = ? AND name = ?').run(
        access.repo.id,
        req.params.branch
      );
      db.prepare('DELETE FROM repo_files WHERE repo_id = ? AND branch_name = ?').run(
        access.repo.id,
        req.params.branch
      );
      logActivity(access.repo.id, req.user!.id, 'deleted', 'branch', req.params.branch);
      res.json({ ok: true });
    }
  );

  router.get('/repos/:owner/:name/commits', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const branch = String(req.query.branch || access.repo.default_branch);
    const rows = db
      .prepare(
        `SELECT c.*, u.username as author_username, u.avatar_url as author_avatar
         FROM commits c
         LEFT JOIN users u ON u.id = c.author_id
         WHERE c.repo_id = ? AND c.branch_name = ?
         ORDER BY c.id DESC`
      )
      .all(access.repo.id, branch) as Array<Record<string, unknown>>;

    const commits = access.canWrite
      ? rows
      : rows.map((c) => ({ ...c, snapshot_json: '[]' }));
    res.json({ commits });
  });

  router.post('/repos/:owner/:name/commits', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required to commit.' });
      return;
    }

    const { branch = access.repo.default_branch, message } = req.body as {
      branch?: string;
      message?: string;
    };
    const cleanMsg = (message || '').trim() || 'Update project files';

    const currentFiles = db
      .prepare('SELECT path, content, language FROM repo_files WHERE repo_id = ? AND branch_name = ?')
      .all(access.repo.id, branch) as Array<{ path: string; content: string; language: string }>;

    const lastCommit = db
      .prepare(
        'SELECT snapshot_json FROM commits WHERE repo_id = ? AND branch_name = ? ORDER BY id DESC LIMIT 1'
      )
      .get(access.repo.id, branch) as { snapshot_json: string } | undefined;

    const prevFiles: Array<{ path: string; content: string }> = lastCommit
      ? JSON.parse(lastCommit.snapshot_json || '[]')
      : [];
    const diffSummary = computeFileDiffSummary(prevFiles, currentFiles);

    const hash = crypto
      .createHash('sha1')
      .update(`${access.repo.id}-${branch}-${Date.now()}-${cleanMsg}`)
      .digest('hex')
      .slice(0, 7);

    const info = db
      .prepare(
        `INSERT INTO commits (repo_id, branch_name, hash, message, author_id, snapshot_json, diff_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        access.repo.id,
        branch,
        hash,
        cleanMsg,
        req.user!.id,
        JSON.stringify(currentFiles),
        diffSummary
      );

    db.prepare(`UPDATE repositories SET updated_at = datetime('now') WHERE id = ?`).run(
      access.repo.id
    );
    logActivity(access.repo.id, req.user!.id, 'committed', 'branch', branch, `${hash}: ${cleanMsg} (${diffSummary})`);

    const commit = db
      .prepare(
        `SELECT c.*, u.username as author_username, u.avatar_url as author_avatar
         FROM commits c LEFT JOIN users u ON u.id = c.author_id WHERE c.id = ?`
      )
      .get(info.lastInsertRowid);

    res.status(201).json({ commit });
  });

  router.post(
    '/repos/:owner/:name/commits/:commitId/restore',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canWrite) {
        res.status(403).json({ error: 'Write access required to restore versions.' });
        return;
      }

      const commit = db
        .prepare('SELECT * FROM commits WHERE id = ? AND repo_id = ?')
        .get(Number(req.params.commitId), access.repo.id) as
        | { id: number; branch_name: string; hash: string; snapshot_json: string }
        | undefined;

      if (!commit) {
        res.status(404).json({ error: 'Commit version not found.' });
        return;
      }

      const snapshot = JSON.parse(commit.snapshot_json || '[]') as Array<{
        path: string;
        content: string;
        language?: string;
      }>;

      db.prepare('DELETE FROM repo_files WHERE repo_id = ? AND branch_name = ?').run(
        access.repo.id,
        commit.branch_name
      );
      const insertFile = db.prepare(
        `INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const f of snapshot) {
        insertFile.run(
          access.repo.id,
          commit.branch_name,
          f.path,
          f.content,
          f.language || inferLanguageFromPath(f.path),
          req.user!.id
        );
      }

      const hash = crypto
        .createHash('sha1')
        .update(`restore-${commit.id}-${Date.now()}`)
        .digest('hex')
        .slice(0, 7);
      db.prepare(
        `INSERT INTO commits (repo_id, branch_name, hash, message, author_id, snapshot_json, diff_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        access.repo.id,
        commit.branch_name,
        hash,
        `Restore snapshot ${commit.hash}`,
        req.user!.id,
        commit.snapshot_json,
        `Restored ${snapshot.length} files from ${commit.hash}`
      );

      logActivity(
        access.repo.id,
        req.user!.id,
        'restored',
        'commit',
        commit.hash,
        `Restored branch ${commit.branch_name} to ${commit.hash}`
      );
      broadcastToRoom(`${access.repo.id}:${commit.branch_name}`, {
        type: 'files:reload',
        username: req.user!.username,
      });

      res.json({ ok: true, branch: commit.branch_name });
    }
  );

  // --- ISSUES ---
  router.get('/repos/:owner/:name/issues', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const issues = db
      .prepare(
        `SELECT i.*, u.username as author_username, u.avatar_url as author_avatar,
                (SELECT COUNT(*) FROM issue_comments ic WHERE ic.issue_id = i.id) as comments_count
         FROM issues i
         LEFT JOIN users u ON u.id = i.author_id
         WHERE i.repo_id = ?
         ORDER BY i.number DESC`
      )
      .all(access.repo.id) as Array<Record<string, unknown>>;

    const withComments = issues.map((issue) => ({
      ...issue,
      labels: JSON.parse(String(issue.labels || '[]')),
      comments: db
        .prepare(
          `SELECT ic.*, u.username as author_username, u.avatar_url as author_avatar
           FROM issue_comments ic LEFT JOIN users u ON u.id = ic.author_id
           WHERE ic.issue_id = ? ORDER BY ic.id ASC`
        )
        .all(issue.id),
    }));

    res.json({ issues: withComments });
  });

  router.post('/repos/:owner/:name/issues', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const { title, body = '', labels = [] } = req.body as {
      title?: string;
      body?: string;
      labels?: string[];
    };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Issue title is required.' });
      return;
    }

    const maxNum = (
      db.prepare('SELECT COALESCE(MAX(number), 0) as m FROM issues WHERE repo_id = ?').get(access.repo.id) as {
        m: number;
      }
    ).m;
    const nextNum = maxNum + 1;

    db.prepare(
      `INSERT INTO issues (repo_id, number, title, body, status, labels, author_id)
       VALUES (?, ?, ?, ?, 'open', ?, ?)`
    ).run(
      access.repo.id,
      nextNum,
      title.trim(),
      body.trim(),
      JSON.stringify(Array.isArray(labels) ? labels.slice(0, 5) : []),
      req.user!.id
    );

    logActivity(access.repo.id, req.user!.id, 'opened', 'issue', `#${nextNum}`, title.trim());
    createNotification({
      userId: access.repo.owner_id,
      actorId: req.user!.id,
      type: 'comment',
      repoId: access.repo.id,
      title: `@${req.user!.username} opened issue #${nextNum} in ${access.repo.name}`,
      body: title.trim(),
      link: `/repo/${access.repo.owner_username}/${access.repo.name}`,
    });
    notifyMentions(
      body,
      req.user!.id,
      req.user!.username,
      access.repo.id,
      `issue #${nextNum}`,
      `/repo/${access.repo.owner_username}/${access.repo.name}`
    );

    res.status(201).json({ number: nextNum });
  });

  router.patch('/repos/:owner/:name/issues/:number', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const issue = db
      .prepare('SELECT * FROM issues WHERE repo_id = ? AND number = ?')
      .get(access.repo.id, Number(req.params.number)) as { id: number; author_id: number } | undefined;
    if (!issue) {
      res.status(404).json({ error: 'Issue not found.' });
      return;
    }
    if (!access.canWrite && issue.author_id !== req.user!.id) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    const { status } = req.body as { status?: 'open' | 'closed' };
    if (status === 'open' || status === 'closed') {
      db.prepare(`UPDATE issues SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        status,
        issue.id
      );
      logActivity(access.repo.id, req.user!.id, status === 'closed' ? 'closed' : 'reopened', 'issue', `#${req.params.number}`);
    }
    res.json({ ok: true });
  });

  router.post(
    '/repos/:owner/:name/issues/:number/comments',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canRead) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      const issue = db
        .prepare('SELECT * FROM issues WHERE repo_id = ? AND number = ?')
        .get(access.repo.id, Number(req.params.number)) as
        | { id: number; author_id: number; title: string }
        | undefined;
      if (!issue) {
        res.status(404).json({ error: 'Issue not found.' });
        return;
      }
      const { body } = req.body as { body?: string };
      if (!body?.trim()) {
        res.status(400).json({ error: 'Comment body is required.' });
        return;
      }

      db.prepare('INSERT INTO issue_comments (issue_id, author_id, body) VALUES (?, ?, ?)').run(
        issue.id,
        req.user!.id,
        body.trim()
      );
      logActivity(access.repo.id, req.user!.id, 'commented', 'issue', `#${req.params.number}`);

      if (issue.author_id && issue.author_id !== req.user!.id) {
        createNotification({
          userId: issue.author_id,
          actorId: req.user!.id,
          type: 'comment',
          repoId: access.repo.id,
          title: `@${req.user!.username} commented on issue #${req.params.number}`,
          body: body.trim().slice(0, 140),
          link: `/repo/${access.repo.owner_username}/${access.repo.name}`,
        });
      }
      notifyMentions(
        body,
        req.user!.id,
        req.user!.username,
        access.repo.id,
        `issue #${req.params.number}`,
        `/repo/${access.repo.owner_username}/${access.repo.name}`
      );

      res.status(201).json({ ok: true });
    }
  );

  // --- PULL REQUESTS ---
  router.get('/repos/:owner/:name/pulls', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const pulls = db
      .prepare(
        `SELECT p.*, u.username as author_username, u.avatar_url as author_avatar,
                m.username as merged_by_username
         FROM pull_requests p
         LEFT JOIN users u ON u.id = p.author_id
         LEFT JOIN users m ON m.id = p.merged_by
         WHERE p.repo_id = ?
         ORDER BY p.number DESC`
      )
      .all(access.repo.id) as Array<Record<string, unknown>>;

    const enriched = pulls.map((pr) => {
      const sourceFiles = db
        .prepare('SELECT path, content FROM repo_files WHERE repo_id = ? AND branch_name = ?')
        .all(access.repo.id, pr.source_branch) as Array<{ path: string; content: string }>;
      const targetFiles = db
        .prepare('SELECT path, content FROM repo_files WHERE repo_id = ? AND branch_name = ?')
        .all(access.repo.id, pr.target_branch) as Array<{ path: string; content: string }>;

      const targetMap = new Map(targetFiles.map((f) => [f.path, f.content]));
      const sourceMap = new Map(sourceFiles.map((f) => [f.path, f.content]));
      const diffs: Array<{ path: string; status: 'added' | 'modified' | 'deleted'; before: string; after: string }> = [];

      for (const [p, content] of sourceMap) {
        const prev = targetMap.get(p);
        if (prev === undefined) {
          diffs.push({ path: p, status: 'added', before: '', after: content });
        } else if (prev !== content) {
          diffs.push({ path: p, status: 'modified', before: prev, after: content });
        }
      }
      for (const [p, prev] of targetMap) {
        if (!sourceMap.has(p)) {
          diffs.push({ path: p, status: 'deleted', before: prev, after: '' });
        }
      }

      const comments = db
        .prepare(
          `SELECT pc.*, u.username as author_username, u.avatar_url as author_avatar
           FROM pr_comments pc LEFT JOIN users u ON u.id = pc.author_id
           WHERE pc.pr_id = ? ORDER BY pc.id ASC`
        )
        .all(pr.id);

      return { ...pr, diffs, comments };
    });

    res.json({ pulls: enriched });
  });

  router.post('/repos/:owner/:name/pulls', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canWrite) {
      res.status(403).json({ error: 'Write access required to open a pull request.' });
      return;
    }

    const { title, body = '', sourceBranch, targetBranch = access.repo.default_branch } = req.body as {
      title?: string;
      body?: string;
      sourceBranch?: string;
      targetBranch?: string;
    };

    if (!title?.trim() || !sourceBranch || !targetBranch || sourceBranch === targetBranch) {
      res.status(400).json({ error: 'Valid title and distinct source/target branches are required.' });
      return;
    }

    const maxNum = (
      db
        .prepare('SELECT COALESCE(MAX(number), 0) as m FROM pull_requests WHERE repo_id = ?')
        .get(access.repo.id) as { m: number }
    ).m;
    const nextNum = maxNum + 1;

    db.prepare(
      `INSERT INTO pull_requests (repo_id, number, title, body, source_branch, target_branch, status, author_id)
       VALUES (?, ?, ?, ?, ?, ?, 'open', ?)`
    ).run(access.repo.id, nextNum, title.trim(), body.trim(), sourceBranch, targetBranch, req.user!.id);

    logActivity(
      access.repo.id,
      req.user!.id,
      'opened',
      'pull request',
      `#${nextNum}`,
      `${sourceBranch} -> ${targetBranch}: ${title.trim()}`
    );

    createNotification({
      userId: access.repo.owner_id,
      actorId: req.user!.id,
      type: 'pr',
      repoId: access.repo.id,
      title: `@${req.user!.username} opened pull request #${nextNum}`,
      body: title.trim(),
      link: `/repo/${access.repo.owner_username}/${access.repo.name}`,
    });

    res.status(201).json({ number: nextNum });
  });

  router.post(
    '/repos/:owner/:name/pulls/:number/merge',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canWrite) {
        res.status(403).json({ error: 'Write access required to merge pull requests.' });
        return;
      }

      const pr = db
        .prepare('SELECT * FROM pull_requests WHERE repo_id = ? AND number = ?')
        .get(access.repo.id, Number(req.params.number)) as
        | {
            id: number;
            number: number;
            title: string;
            source_branch: string;
            target_branch: string;
            status: string;
            author_id: number;
          }
        | undefined;

      if (!pr || pr.status !== 'open') {
        res.status(400).json({ error: 'Pull request is not open.' });
        return;
      }

      const sourceFiles = db
        .prepare('SELECT path, content, language FROM repo_files WHERE repo_id = ? AND branch_name = ?')
        .all(access.repo.id, pr.source_branch) as Array<{
        path: string;
        content: string;
        language: string;
      }>;

      db.prepare('DELETE FROM repo_files WHERE repo_id = ? AND branch_name = ?').run(
        access.repo.id,
        pr.target_branch
      );
      const insertFile = db.prepare(
        `INSERT INTO repo_files (repo_id, branch_name, path, content, language, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const f of sourceFiles) {
        insertFile.run(access.repo.id, pr.target_branch, f.path, f.content, f.language, req.user!.id);
      }

      const hash = crypto
        .createHash('sha1')
        .update(`merge-${pr.id}-${Date.now()}`)
        .digest('hex')
        .slice(0, 7);
      db.prepare(
        `INSERT INTO commits (repo_id, branch_name, hash, message, author_id, snapshot_json, diff_summary)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        access.repo.id,
        pr.target_branch,
        hash,
        `Merge pull request #${pr.number} from ${pr.source_branch}`,
        req.user!.id,
        JSON.stringify(sourceFiles),
        `Merged ${pr.source_branch} into ${pr.target_branch}`
      );

      db.prepare(
        `UPDATE pull_requests SET status = 'merged', merged_by = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(req.user!.id, pr.id);

      logActivity(
        access.repo.id,
        req.user!.id,
        'merged',
        'pull request',
        `#${pr.number}`,
        `Merged ${pr.source_branch} into ${pr.target_branch}`
      );

      if (pr.author_id && pr.author_id !== req.user!.id) {
        createNotification({
          userId: pr.author_id,
          actorId: req.user!.id,
          type: 'pr',
          repoId: access.repo.id,
          title: `@${req.user!.username} merged your pull request #${pr.number}`,
          body: pr.title,
          link: `/repo/${access.repo.owner_username}/${access.repo.name}`,
        });
      }

      broadcastToRoom(`${access.repo.id}:${pr.target_branch}`, {
        type: 'files:reload',
        username: req.user!.username,
      });

      res.json({ ok: true });
    }
  );

  router.post(
    '/repos/:owner/:name/pulls/:number/close',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canWrite) {
        res.status(403).json({ error: 'Write access required.' });
        return;
      }
      db.prepare(
        `UPDATE pull_requests SET status = 'closed', updated_at = datetime('now') WHERE repo_id = ? AND number = ?`
      ).run(access.repo.id, Number(req.params.number));
      logActivity(access.repo.id, req.user!.id, 'closed', 'pull request', `#${req.params.number}`);
      res.json({ ok: true });
    }
  );

  router.post(
    '/repos/:owner/:name/pulls/:number/comments',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canRead) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      const pr = db
        .prepare('SELECT id, author_id FROM pull_requests WHERE repo_id = ? AND number = ?')
        .get(access.repo.id, Number(req.params.number)) as
        | { id: number; author_id: number }
        | undefined;
      if (!pr) {
        res.status(404).json({ error: 'Pull request not found.' });
        return;
      }
      const { body } = req.body as { body?: string };
      if (!body?.trim()) {
        res.status(400).json({ error: 'Comment body is required.' });
        return;
      }
      db.prepare('INSERT INTO pr_comments (pr_id, author_id, body) VALUES (?, ?, ?)').run(
        pr.id,
        req.user!.id,
        body.trim()
      );
      notifyMentions(
        body,
        req.user!.id,
        req.user!.username,
        access.repo.id,
        `pull request #${req.params.number}`,
        `/repo/${access.repo.owner_username}/${access.repo.name}`
      );
      res.status(201).json({ ok: true });
    }
  );

  // --- DISCUSSIONS ---
  router.get('/repos/:owner/:name/discussions', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const discussions = db
      .prepare(
        `SELECT d.*, u.username as author_username, u.avatar_url as author_avatar
         FROM discussions d LEFT JOIN users u ON u.id = d.author_id
         WHERE d.repo_id = ?
         ORDER BY d.id DESC`
      )
      .all(access.repo.id) as Array<Record<string, unknown>>;

    const withComments = discussions.map((d) => ({
      ...d,
      comments: db
        .prepare(
          `SELECT dc.*, u.username as author_username, u.avatar_url as author_avatar
           FROM discussion_comments dc LEFT JOIN users u ON u.id = dc.author_id
           WHERE dc.discussion_id = ? ORDER BY dc.id ASC`
        )
        .all(d.id),
    }));

    res.json({ discussions: withComments });
  });

  router.post('/repos/:owner/:name/discussions', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const { title, body = '', category = 'General' } = req.body as {
      title?: string;
      body?: string;
      category?: string;
    };
    if (!title?.trim()) {
      res.status(400).json({ error: 'Discussion title is required.' });
      return;
    }
    const maxNum = (
      db
        .prepare('SELECT COALESCE(MAX(number), 0) as m FROM discussions WHERE repo_id = ?')
        .get(access.repo.id) as { m: number }
    ).m;
    const nextNum = maxNum + 1;

    db.prepare(
      `INSERT INTO discussions (repo_id, number, title, body, category, author_id)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(access.repo.id, nextNum, title.trim(), body.trim(), category, req.user!.id);

    logActivity(access.repo.id, req.user!.id, 'started', 'discussion', `#${nextNum}`, title.trim());
    notifyMentions(
      body,
      req.user!.id,
      req.user!.username,
      access.repo.id,
      `discussion #${nextNum}`,
      `/repo/${access.repo.owner_username}/${access.repo.name}`
    );
    res.status(201).json({ number: nextNum });
  });

  router.post(
    '/repos/:owner/:name/discussions/:number/upvote',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canRead) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      db.prepare('UPDATE discussions SET upvotes = upvotes + 1 WHERE repo_id = ? AND number = ?').run(
        access.repo.id,
        Number(req.params.number)
      );
      res.json({ ok: true });
    }
  );

  router.post(
    '/repos/:owner/:name/discussions/:number/comments',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canRead) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      const disc = db
        .prepare('SELECT id, author_id FROM discussions WHERE repo_id = ? AND number = ?')
        .get(access.repo.id, Number(req.params.number)) as
        | { id: number; author_id: number }
        | undefined;
      if (!disc) {
        res.status(404).json({ error: 'Discussion not found.' });
        return;
      }
      const { body } = req.body as { body?: string };
      if (!body?.trim()) {
        res.status(400).json({ error: 'Reply cannot be empty.' });
        return;
      }
      db.prepare('INSERT INTO discussion_comments (discussion_id, author_id, body) VALUES (?, ?, ?)').run(
        disc.id,
        req.user!.id,
        body.trim()
      );
      if (disc.author_id && disc.author_id !== req.user!.id) {
        createNotification({
          userId: disc.author_id,
          actorId: req.user!.id,
          type: 'comment',
          repoId: access.repo.id,
          title: `@${req.user!.username} replied to discussion #${req.params.number}`,
          body: body.trim().slice(0, 140),
          link: `/repo/${access.repo.owner_username}/${access.repo.name}`,
        });
      }
      notifyMentions(
        body,
        req.user!.id,
        req.user!.username,
        access.repo.id,
        `discussion #${req.params.number}`,
        `/repo/${access.repo.owner_username}/${access.repo.name}`
      );
      res.status(201).json({ ok: true });
    }
  );

  // --- COLLABORATORS & PERMISSIONS ---
  router.post(
    '/repos/:owner/:name/collaborators',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canAdmin) {
        res.status(403).json({ error: 'Admin permission required to invite collaborators.' });
        return;
      }
      const { username, role = 'write' } = req.body as {
        username?: string;
        role?: 'read' | 'write' | 'admin';
      };
      if (!['read', 'write', 'admin'].includes(role)) {
        res.status(400).json({ error: 'Invalid role.' });
        return;
      }

      const target = db
        .prepare('SELECT id, username FROM users WHERE LOWER(username) = LOWER(?)')
        .get((username || '').trim()) as { id: number; username: string } | undefined;
      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (target.id === access.repo.owner_id) {
        res.status(400).json({ error: 'User is already the repository owner.' });
        return;
      }

      const existing = db
        .prepare('SELECT id FROM collaborators WHERE repo_id = ? AND user_id = ?')
        .get(access.repo.id, target.id) as { id: number } | undefined;

      let inviteId: number;
      if (existing) {
        db.prepare(`UPDATE collaborators SET role = ?, status = 'pending' WHERE id = ?`).run(
          role,
          existing.id
        );
        inviteId = existing.id;
      } else {
        const info = db
          .prepare(
            `INSERT INTO collaborators (repo_id, user_id, role, status, invited_by)
             VALUES (?, ?, ?, 'pending', ?)`
          )
          .run(access.repo.id, target.id, role, req.user!.id);
        inviteId = info.lastInsertRowid as number;
      }

      logActivity(
        access.repo.id,
        req.user!.id,
        'invited',
        'collaborator',
        `@${target.username}`,
        `Role: ${role}`
      );

      createNotification({
        userId: target.id,
        actorId: req.user!.id,
        type: 'collab_invite',
        repoId: access.repo.id,
        title: `@${req.user!.username} invited you to collaborate on ${access.repo.owner_username}/${access.repo.name}`,
        body: `Permission level: ${role}`,
        link: `/repo/${access.repo.owner_username}/${access.repo.name}`,
        metadata: { inviteId, role, repoFullName: `${access.repo.owner_username}/${access.repo.name}` },
      });

      res.status(201).json({ inviteId });
    }
  );

  router.patch(
    '/repos/:owner/:name/collaborators/:userId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      if (!access || !access.canAdmin) {
        res.status(403).json({ error: 'Admin permission required.' });
        return;
      }
      const { role } = req.body as { role?: 'read' | 'write' | 'admin' };
      if (!role || !['read', 'write', 'admin'].includes(role)) {
        res.status(400).json({ error: 'Invalid role.' });
        return;
      }
      db.prepare('UPDATE collaborators SET role = ? WHERE repo_id = ? AND user_id = ?').run(
        role,
        access.repo.id,
        Number(req.params.userId)
      );
      logActivity(
        access.repo.id,
        req.user!.id,
        'updated',
        'collaborator',
        `user #${req.params.userId}`,
        `Permission changed to ${role}`
      );
      res.json({ ok: true });
    }
  );

  router.delete(
    '/repos/:owner/:name/collaborators/:userId',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
      const targetUserId = Number(req.params.userId);
      if (!access || (!access.canAdmin && req.user!.id !== targetUserId)) {
        res.status(403).json({ error: 'Permission denied.' });
        return;
      }
      db.prepare('DELETE FROM collaborators WHERE repo_id = ? AND user_id = ?').run(
        access.repo.id,
        targetUserId
      );
      logActivity(access.repo.id, req.user!.id, 'removed', 'collaborator', `user #${targetUserId}`);
      res.json({ ok: true });
    }
  );

  router.post('/invites/:inviteId/respond', requireAuth, (req: AuthedRequest, res: Response) => {
    const invite = db
      .prepare('SELECT * FROM collaborators WHERE id = ? AND user_id = ?')
      .get(Number(req.params.inviteId), req.user!.id) as
      | { id: number; repo_id: number; role: string }
      | undefined;

    if (!invite) {
      res.status(404).json({ error: 'Collaboration invite not found.' });
      return;
    }

    const { accept } = req.body as { accept?: boolean };
    if (accept) {
      db.prepare(`UPDATE collaborators SET status = 'accepted' WHERE id = ?`).run(invite.id);
      logActivity(
        invite.repo_id,
        req.user!.id,
        'joined',
        'repository',
        'collaborator',
        `Accepted ${invite.role} access`
      );
    } else {
      db.prepare('DELETE FROM collaborators WHERE id = ?').run(invite.id);
    }

    db.prepare(
      `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND type = 'collab_invite' AND metadata_json LIKE ?`
    ).run(req.user!.id, `%"inviteId":${invite.id}%`);

    res.json({ ok: true, accepted: Boolean(accept) });
  });

  // --- ACTIVITY LOGS ---
  router.get('/repos/:owner/:name/activity', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }
    const logs = db
      .prepare(
        `SELECT a.*, u.username as actor_username, u.avatar_url as actor_avatar
         FROM activity_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         WHERE a.repo_id = ?
         ORDER BY a.id DESC
         LIMIT 100`
      )
      .all(access.repo.id);
    res.json({ logs });
  });

  // --- NOTIFICATIONS ---
  router.get('/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT n.*, u.username as actor_username, u.avatar_url as actor_avatar
         FROM notifications n
         LEFT JOIN users u ON u.id = n.actor_id
         WHERE n.user_id = ?
         ORDER BY n.id DESC
         LIMIT 50`
      )
      .all(req.user!.id) as Array<Record<string, unknown>>;

    const unreadCount = rows.filter((r) => r.is_read === 0).length;
    res.json({
      notifications: rows.map((r) => ({
        ...r,
        metadata: JSON.parse(String(r.metadata_json || '{}')),
      })),
      unreadCount,
    });
  });

  router.post('/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
      Number(req.params.id),
      req.user!.id
    );
    res.json({ ok: true });
  });

  // --- COLLABORATIVE EDITOR CHAT ---
  router.get('/repos/:owner/:name/chat', (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user?.id ?? null);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT m.id, m.repo_id, m.branch_name, m.sender_id, m.message, m.created_at,
                u.username as sender_username, u.display_name as sender_display_name, u.avatar_url as sender_avatar
         FROM repo_chat_messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.repo_id = ?
         ORDER BY m.id DESC
         LIMIT 150`
      )
      .all(access.repo.id);

    res.json({ messages: rows.reverse() });
  });

  router.post('/repos/:owner/:name/chat', requireAuth, (req: AuthedRequest, res: Response) => {
    const access = resolveRepoAccess(req.params.owner, req.params.name, req.user!.id);
    if (!access || !access.canRead) {
      res.status(404).json({ error: 'Repository not found.' });
      return;
    }

    const { message, branch = access.repo.default_branch } = req.body as {
      message?: string;
      branch?: string;
    };

    const cleanMsg = String(message || '').trim().slice(0, 2000);
    if (!cleanMsg) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const cleanBranch = String(branch || access.repo.default_branch).trim().slice(0, 64) || 'main';
    const info = db
      .prepare(
        `INSERT INTO repo_chat_messages (repo_id, branch_name, sender_id, message)
         VALUES (?, ?, ?, ?)`
      )
      .run(access.repo.id, cleanBranch, req.user!.id, cleanMsg);

    const saved = db
      .prepare(
        `SELECT m.id, m.repo_id, m.branch_name, m.sender_id, m.message, m.created_at,
                u.username as sender_username, u.display_name as sender_display_name, u.avatar_url as sender_avatar
         FROM repo_chat_messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.id = ?`
      )
      .get(info.lastInsertRowid);

    broadcastToRepo(access.repo.id, {
      type: 'chat:message',
      message: saved,
    });

    notifyMentions(
      cleanMsg,
      req.user!.id,
      req.user!.username,
      access.repo.id,
      `editor chat (${access.repo.owner_username}/${access.repo.name})`,
      `/repo/${access.repo.owner_username}/${access.repo.name}`
    );

    res.status(201).json({ message: saved });
  });

  // --- PLATFORM CHANGELOGS ---
  router.get('/changelogs', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, version, title, summary, category, items_json, author_username, created_at
         FROM changelogs
         ORDER BY id DESC
         LIMIT 100`
      )
      .all() as Array<{
      id: number;
      version: string;
      title: string;
      summary: string;
      category: string;
      items_json: string;
      author_username: string;
      created_at: string;
    }>;

    const changelogs = rows.map((row) => {
      let items: string[] = [];
      try {
        const parsed = JSON.parse(row.items_json);
        if (Array.isArray(parsed)) items = parsed.map((x) => String(x));
      } catch {
        items = [];
      }
      return {
        id: row.id,
        version: row.version,
        title: row.title,
        summary: row.summary,
        category: row.category,
        items,
        author_username: row.author_username,
        created_at: row.created_at,
      };
    });

    res.json({ changelogs });
  });

  router.post('/changelogs', requireAuth, (req: AuthedRequest, res: Response) => {
    const {
      version,
      title,
      summary = '',
      category = 'Feature',
      items,
    } = req.body as {
      version?: string;
      title?: string;
      summary?: string;
      category?: string;
      items?: string[] | string;
    };

    const cleanVersion = String(version || '').trim().slice(0, 32);
    const cleanTitle = String(title || '').trim().slice(0, 120);
    const cleanSummary = String(summary || '').trim().slice(0, 500);
    const allowedCategories = new Set(['Feature', 'Fix', 'Improvement', 'Security']);
    const cleanCategory = allowedCategories.has(String(category)) ? String(category) : 'Feature';

    if (!cleanVersion || !cleanTitle) {
      res.status(400).json({ error: 'Version and title are required.' });
      return;
    }

    const parsedItems = Array.isArray(items)
      ? items.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : typeof items === 'string'
        ? items
            .split('\n')
            .map((s) => s.replace(/^[-*]\s*/, '').trim())
            .filter(Boolean)
            .slice(0, 20)
        : [];

    const info = db
      .prepare(
        `INSERT INTO changelogs (version, title, summary, category, items_json, author_username)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        cleanVersion,
        cleanTitle,
        cleanSummary,
        cleanCategory,
        JSON.stringify(parsedItems),
        req.user!.username
      );

    const created = db
      .prepare(
        `SELECT id, version, title, summary, category, items_json, author_username, created_at
         FROM changelogs WHERE id = ?`
      )
      .get(info.lastInsertRowid) as {
      id: number;
      version: string;
      title: string;
      summary: string;
      category: string;
      items_json: string;
      author_username: string;
      created_at: string;
    };

    res.status(201).json({
      changelog: {
        id: created.id,
        version: created.version,
        title: created.title,
        summary: created.summary,
        category: created.category,
        items: parsedItems,
        author_username: created.author_username,
        created_at: created.created_at,
      },
    });
  });

  // --- GLOBAL ANNOUNCEMENTS (PUBLIC READ) ---
  router.get('/announcements/active', (_req: Request, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, title, message, severity, is_active, created_by, created_at
         FROM global_announcements
         WHERE is_active = 1
         ORDER BY id DESC
         LIMIT 5`
      )
      .all() as Array<Record<string, unknown>>;

    res.json({
      announcements: rows.map((r) => ({
        ...r,
        is_active: Boolean(r.is_active),
      })),
    });
  });

  // --- ADMIN PANEL (RESTRICTED TO ROOT ADMINS meta/serpent/oath & GRANTED ADMINS) ---
  router.get('/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const rawUsers = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.bio,
                COALESCE(u.headline, '') as headline,
                COALESCE(u.skills, '[]') as skills,
                COALESCE(u.status_text, '') as status_text,
                COALESCE(u.avatar_url, '') as avatar_url,
                u.location,
                COALESCE(u.is_admin, 0) as is_admin,
                COALESCE(u.is_banned, 0) as is_banned,
                u.created_at,
                (SELECT COUNT(*) FROM repositories r WHERE r.owner_id = u.id) as repos_count,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) as followers_count
         FROM users u
         ORDER BY u.id ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const users = rawUsers.map((u) => {
      const uname = String(u.username || '');
      const isRoot = isRootAdminUsername(uname);
      return {
        ...u,
        skills: parseSkillsJson(u.skills),
        is_root_admin: isRoot,
        is_admin: isRoot || Boolean(u.is_admin),
        is_banned: isRoot ? false : Boolean(u.is_banned),
      };
    });

    const repositories = db
      .prepare(
        `SELECT r.*, u.username as owner_username
         FROM repositories r
         JOIN users u ON u.id = r.owner_id
         ORDER BY r.updated_at DESC
         LIMIT 200`
      )
      .all();

    const announcementsRaw = db
      .prepare(
        `SELECT id, title, message, severity, is_active, created_by, created_at
         FROM global_announcements
         ORDER BY id DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const announcements = announcementsRaw.map((a) => ({
      ...a,
      is_active: Boolean(a.is_active),
    }));

    const changelogs = (
      db
        .prepare(
          `SELECT id, version, title, summary, category, items_json, author_username, created_at
           FROM changelogs ORDER BY id DESC LIMIT 50`
        )
        .all() as Array<Record<string, unknown>>
    ).map((c) => {
      let items: string[] = [];
      try {
        items = JSON.parse(String(c.items_json || '[]'));
      } catch {
        items = [];
      }
      return { ...c, items };
    });

    const adminLogs = db
      .prepare(
        `SELECT id, admin_username, action, target, details, created_at
         FROM admin_logs ORDER BY id DESC LIMIT 100`
      )
      .all();

    const stats = {
      totalUsers: users.length,
      totalAdmins: users.filter((u) => u.is_admin).length,
      totalRepos: repositories.length,
      activeAnnouncements: announcements.filter((a) => a.is_active).length,
      totalFiles: (db.prepare('SELECT COUNT(*) as c FROM repo_files').get() as { c: number }).c,
      totalCommits: (db.prepare('SELECT COUNT(*) as c FROM commits').get() as { c: number }).c,
    };

    res.json({
      users,
      repositories,
      announcements,
      changelogs,
      adminLogs,
      stats,
    });
  });

  router.patch(
    '/admin/users/:id/admin',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const targetId = Number(req.params.id);
      const { is_admin } = req.body as { is_admin?: boolean };
      const target = db
        .prepare('SELECT id, username, is_admin FROM users WHERE id = ?')
        .get(targetId) as { id: number; username: string; is_admin: number } | undefined;

      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (isRootAdminUsername(target.username) && !is_admin) {
        res.status(403).json({ error: 'Root administrators cannot have admin access revoked.' });
        return;
      }

      const nextAdmin = isRootAdminUsername(target.username) ? 1 : is_admin ? 1 : 0;
      db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(nextAdmin, targetId);

      logAdminAction(
        req.user!.username,
        nextAdmin ? 'granted_admin' : 'revoked_admin',
        `@${target.username}`,
        nextAdmin ? 'Granted Admin Panel access' : 'Revoked Admin Panel access'
      );

      res.json({ ok: true, is_admin: Boolean(nextAdmin) });
    }
  );

  router.patch(
    '/admin/users/:id/ban',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const targetId = Number(req.params.id);
      const { is_banned } = req.body as { is_banned?: boolean };
      const target = db
        .prepare('SELECT id, username FROM users WHERE id = ?')
        .get(targetId) as { id: number; username: string } | undefined;

      if (!target) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      if (isRootAdminUsername(target.username)) {
        res.status(403).json({ error: 'Root administrators cannot be suspended.' });
        return;
      }
      if (target.id === req.user!.id) {
        res.status(400).json({ error: 'You cannot suspend your own account.' });
        return;
      }

      const nextBanned = is_banned ? 1 : 0;
      db.prepare('UPDATE users SET is_banned = ? WHERE id = ?').run(nextBanned, targetId);
      if (nextBanned) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      }

      logAdminAction(
        req.user!.username,
        nextBanned ? 'suspended_user' : 'unsuspended_user',
        `@${target.username}`,
        nextBanned ? 'Account suspended' : 'Suspension lifted'
      );

      res.json({ ok: true, is_banned: Boolean(nextBanned) });
    }
  );

  router.post(
    '/admin/announcements',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const { title, message, severity = 'info' } = req.body as {
        title?: string;
        message?: string;
        severity?: string;
      };
      const cleanTitle = String(title || '').trim().slice(0, 120);
      const cleanMsg = String(message || '').trim().slice(0, 600);
      const allowedSev = new Set(['info', 'warning', 'alert', 'success']);
      const cleanSev = allowedSev.has(String(severity)) ? String(severity) : 'info';

      if (!cleanTitle || !cleanMsg) {
        res.status(400).json({ error: 'Announcement title and message are required.' });
        return;
      }

      const info = db
        .prepare(
          `INSERT INTO global_announcements (title, message, severity, is_active, created_by)
           VALUES (?, ?, ?, 1, ?)`
        )
        .run(cleanTitle, cleanMsg, cleanSev, req.user!.username);

      logAdminAction(
        req.user!.username,
        'posted_announcement',
        cleanTitle,
        `[${cleanSev}] ${cleanMsg.slice(0, 120)}`
      );

      const created = db
        .prepare(
          `SELECT id, title, message, severity, is_active, created_by, created_at
           FROM global_announcements WHERE id = ?`
        )
        .get(info.lastInsertRowid) as Record<string, unknown>;

      broadcastGlobal({ type: 'announcement:update' });

      res.status(201).json({
        announcement: { ...created, is_active: Boolean(created.is_active) },
      });
    }
  );

  router.patch(
    '/admin/announcements/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db
        .prepare('SELECT id, title, is_active FROM global_announcements WHERE id = ?')
        .get(id) as { id: number; title: string; is_active: number } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Announcement not found.' });
        return;
      }

      const { is_active } = req.body as { is_active?: boolean };
      const nextActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active ? 0 : 1;
      db.prepare('UPDATE global_announcements SET is_active = ? WHERE id = ?').run(nextActive, id);

      logAdminAction(
        req.user!.username,
        nextActive ? 'activated_announcement' : 'deactivated_announcement',
        existing.title
      );

      broadcastGlobal({ type: 'announcement:update' });
      res.json({ ok: true, is_active: Boolean(nextActive) });
    }
  );

  router.delete(
    '/admin/announcements/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = Number(req.params.id);
      const existing = db
        .prepare('SELECT id, title FROM global_announcements WHERE id = ?')
        .get(id) as { id: number; title: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Announcement not found.' });
        return;
      }
      db.prepare('DELETE FROM global_announcements WHERE id = ?').run(id);
      logAdminAction(req.user!.username, 'deleted_announcement', existing.title);
      broadcastGlobal({ type: 'announcement:update' });
      res.json({ ok: true });
    }
  );

  router.patch(
    '/admin/repos/:id/feature',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const repoId = Number(req.params.id);
      const { is_featured } = req.body as { is_featured?: boolean };
      const repo = db
        .prepare(
          `SELECT r.id, r.name, u.username as owner_username
           FROM repositories r JOIN users u ON u.id = r.owner_id WHERE r.id = ?`
        )
        .get(repoId) as { id: number; name: string; owner_username: string } | undefined;

      if (!repo) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }

      const nextFeatured = is_featured ? 1 : 0;
      db.prepare('UPDATE repositories SET is_featured = ? WHERE id = ?').run(nextFeatured, repoId);
      logAdminAction(
        req.user!.username,
        nextFeatured ? 'featured_repo' : 'unfeatured_repo',
        `${repo.owner_username}/${repo.name}`
      );
      res.json({ ok: true, is_featured: Boolean(nextFeatured) });
    }
  );

  router.patch(
    '/admin/repos/:id/visibility',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const repoId = Number(req.params.id);
      const { visibility } = req.body as { visibility?: 'public' | 'private' };
      if (visibility !== 'public' && visibility !== 'private') {
        res.status(400).json({ error: 'Visibility must be public or private.' });
        return;
      }
      const repo = db
        .prepare(
          `SELECT r.id, r.name, u.username as owner_username
           FROM repositories r JOIN users u ON u.id = r.owner_id WHERE r.id = ?`
        )
        .get(repoId) as { id: number; name: string; owner_username: string } | undefined;
      if (!repo) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      db.prepare('UPDATE repositories SET visibility = ? WHERE id = ?').run(visibility, repoId);
      logAdminAction(
        req.user!.username,
        'changed_repo_visibility',
        `${repo.owner_username}/${repo.name}`,
        `Set to ${visibility}`
      );
      res.json({ ok: true, visibility });
    }
  );

  router.delete(
    '/admin/repos/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const repoId = Number(req.params.id);
      const repo = db
        .prepare(
          `SELECT r.id, r.name, u.username as owner_username
           FROM repositories r JOIN users u ON u.id = r.owner_id WHERE r.id = ?`
        )
        .get(repoId) as { id: number; name: string; owner_username: string } | undefined;
      if (!repo) {
        res.status(404).json({ error: 'Repository not found.' });
        return;
      }
      db.prepare('DELETE FROM repositories WHERE id = ?').run(repoId);
      logAdminAction(
        req.user!.username,
        'deleted_repo',
        `${repo.owner_username}/${repo.name}`
      );
      res.json({ ok: true });
    }
  );

  router.delete(
    '/admin/changelogs/:id',
    requireAuth,
    requireAdmin,
    (req: AuthedRequest, res: Response) => {
      const id = Number(req.params.id);
      const entry = db.prepare('SELECT id, version, title FROM changelogs WHERE id = ?').get(id) as
        | { id: number; version: string; title: string }
        | undefined;
      if (!entry) {
        res.status(404).json({ error: 'Changelog not found.' });
        return;
      }
      db.prepare('DELETE FROM changelogs WHERE id = ?').run(id);
      logAdminAction(req.user!.username, 'deleted_changelog', `${entry.version} ${entry.title}`);
      res.json({ ok: true });
    }
  );

  // --- AI ASSISTANT ---
  router.get('/ai/models', (_req: Request, res: Response) => {
    res.json({
      models: AI_MODELS.map((m) => ({
        id: m.id,
        label: m.label,
        description: m.description,
      })),
    });
  });

  router.post('/ai/chat', handleAiChatStream);

  return router;
}
