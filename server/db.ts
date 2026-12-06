import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.cwd(), '.data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'gitpixel.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      banner_url TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      website TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id INTEGER NOT NULL,
      following_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (follower_id, following_id),
      FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS repositories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
      default_branch TEXT NOT NULL DEFAULT 'main',
      language TEXT NOT NULL DEFAULT 'TypeScript',
      topics TEXT NOT NULL DEFAULT '[]',
      forked_from_id INTEGER,
      stars_count INTEGER NOT NULL DEFAULT 0,
      forks_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (owner_id, name),
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (forked_from_id) REFERENCES repositories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      created_from TEXT NOT NULL DEFAULT 'main',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (repo_id, name),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS repo_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      branch_name TEXT NOT NULL DEFAULT 'main',
      path TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      language TEXT NOT NULL DEFAULT 'plaintext',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_by INTEGER,
      UNIQUE (repo_id, branch_name, path),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS commits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      branch_name TEXT NOT NULL,
      hash TEXT NOT NULL,
      message TEXT NOT NULL,
      author_id INTEGER,
      snapshot_json TEXT NOT NULL DEFAULT '[]',
      diff_summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS collaborators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL DEFAULT 'write' CHECK (role IN ('read', 'write', 'admin')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
      invited_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (repo_id, user_id),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS stars (
      user_id INTEGER NOT NULL,
      repo_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, repo_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS bookmarks (
      user_id INTEGER NOT NULL,
      repo_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, repo_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
      labels TEXT NOT NULL DEFAULT '[]',
      author_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (repo_id, number),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS issue_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      issue_id INTEGER NOT NULL,
      author_id INTEGER,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (issue_id) REFERENCES issues(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS pull_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      source_branch TEXT NOT NULL,
      target_branch TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'merged', 'closed')),
      author_id INTEGER,
      merged_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (repo_id, number),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (merged_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS pr_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pr_id INTEGER NOT NULL,
      author_id INTEGER,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (pr_id) REFERENCES pull_requests(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS discussions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      number INTEGER NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      author_id INTEGER,
      upvotes INTEGER NOT NULL DEFAULT 0,
      answered_comment_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (repo_id, number),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS discussion_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      discussion_id INTEGER NOT NULL,
      author_id INTEGER,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (discussion_id) REFERENCES discussions(id) ON DELETE CASCADE,
      FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      actor_id INTEGER,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_name TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      actor_id INTEGER,
      type TEXT NOT NULL,
      repo_id INTEGER,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      link TEXT NOT NULL DEFAULT '',
      metadata_json TEXT NOT NULL DEFAULT '{}',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS repo_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repo_id INTEGER NOT NULL,
      branch_name TEXT NOT NULL DEFAULT 'main',
      sender_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (repo_id) REFERENCES repositories(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS changelogs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'Feature' CHECK (category IN ('Feature', 'Fix', 'Improvement', 'Security')),
      items_json TEXT NOT NULL DEFAULT '[]',
      author_username TEXT NOT NULL DEFAULT 'gitpixel',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS global_announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'alert', 'success')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_username TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_repos_owner ON repositories(owner_id);
    CREATE INDEX IF NOT EXISTS idx_files_repo_branch ON repo_files(repo_id, branch_name);
    CREATE INDEX IF NOT EXISTS idx_commits_repo_branch ON commits(repo_id, branch_name);
    CREATE INDEX IF NOT EXISTS idx_activity_repo ON activity_logs(repo_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_repo_chat_repo ON repo_chat_messages(repo_id, id ASC);
    CREATE INDEX IF NOT EXISTS idx_changelogs_created ON changelogs(id DESC);
    CREATE INDEX IF NOT EXISTS idx_announcements_active ON global_announcements(is_active, id DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_logs(id DESC);
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'firebase_uid')) {
    db.exec(`ALTER TABLE users ADD COLUMN firebase_uid TEXT`);
  }
  if (!userCols.some((c) => c.name === 'theme')) {
    db.exec(`ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'dark'`);
  }
  if (!userCols.some((c) => c.name === 'is_admin')) {
    db.exec(`ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userCols.some((c) => c.name === 'is_banned')) {
    db.exec(`ALTER TABLE users ADD COLUMN is_banned INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userCols.some((c) => c.name === 'headline')) {
    db.exec(`ALTER TABLE users ADD COLUMN headline TEXT NOT NULL DEFAULT ''`);
  }
  if (!userCols.some((c) => c.name === 'skills')) {
    db.exec(`ALTER TABLE users ADD COLUMN skills TEXT NOT NULL DEFAULT '[]'`);
  }
  if (!userCols.some((c) => c.name === 'status_text')) {
    db.exec(`ALTER TABLE users ADD COLUMN status_text TEXT NOT NULL DEFAULT ''`);
  }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid)`);

  const repoCols = db.prepare('PRAGMA table_info(repositories)').all() as Array<{ name: string }>;
  if (!repoCols.some((c) => c.name === 'is_featured')) {
    db.exec(`ALTER TABLE repositories ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0`);
  }

  const changelogCount = (
    db.prepare('SELECT COUNT(*) as c FROM changelogs').get() as { c: number }
  ).c;
  if (changelogCount === 0) {
    const insertChangelog = db.prepare(
      `INSERT INTO changelogs (version, title, summary, category, items_json, author_username, created_at)
       VALUES (?, ?, ?, ?, ?, 'gitpixel', datetime('now', ?))`
    );
    insertChangelog.run(
      'v1.0.0',
      'gitpixel Initial Release',
      'Core gitpixel platform launch with repositories, branches, commits, pull requests, issues, and profiles.',
      'Feature',
      JSON.stringify([
        'Username & password accounts with persistent sessions, avatars, banners, bios, and followers',
        'Repository creation, branching, commit snapshots, pull requests, issues, discussions, and activity logs',
        'Real-time collaborative editing with live cursor tracking and active collaborator avatars',
      ]),
      '-3 days'
    );
    insertChangelog.run(
      'v1.1.0',
      'Code Editor Workbench & Live Preview',
      'Multi-pane code editor with syntax highlighting, autocomplete, formatting, and live HTML/CSS/JS preview.',
      'Feature',
      JSON.stringify([
        'Stacked and side-by-side split editor panes with language selector and search/replace',
        'Live sandboxed preview with built-in runtime console and AI debugging assistant',
        'Support for HTML, CSS, JavaScript, TypeScript, Python, Lua, Java, C++, C#, PHP, and more',
      ]),
      '-2 days'
    );
    insertChangelog.run(
      'v1.2.0',
      'Collaborator Chat, Settings Modes & Cloud Firestore Sync',
      'Persistent collaborator chat inside the editor, dark/light mode in Settings, and optional Google Firebase sync.',
      'Improvement',
      JSON.stringify([
        'Added real-time persistent Chat panel inside the code editor with unread badge notifications',
        'Moved Light Mode / Dark Mode switching into Settings and repository settings',
        'Connected Cloud Firestore sync for repositories, files, commits, profiles, and editor chat',
      ]),
      '-1 days'
    );
    insertChangelog.run(
      'v1.3.0',
      'ZIP & Code File Import/Export, Interactive Console, Changelogs & Rich Profile Search',
      'Import or export full ZIP projects, HTML bundles, and any code file; filterable DevTools console; Changelogs window; and profile search cards.',
      'Feature',
      JSON.stringify([
        'Import .zip archives, .html files, or any code file via picker or drag-and-drop; export .zip projects or bundled standalone .html',
        'Upgraded editor Console with level filters (All/Errors/Warnings/Logs), inline JS expression runner, and error inspection',
        'Added Changelogs window in gitpixel so users can view updates and add new changelog entries',
        'Upgraded Search to show matching developer profiles with banner, avatar, bio, display name, username, and all published repos',
      ]),
      '0 days'
    );
  }
}
