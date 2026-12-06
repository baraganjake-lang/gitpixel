export interface User {
  id: number;
  username: string;
  display_name: string;
  avatar_url?: string;
  banner_url: string;
  bio: string;
  headline?: string;
  skills?: string[];
  status_text?: string;
  location: string;
  website: string;
  firebase_uid?: string | null;
  theme?: 'light' | 'dark';
  is_admin?: boolean;
  is_root_admin?: boolean;
  is_banned?: boolean;
  created_at: string;
}

export interface RepoSummary {
  id: number;
  owner_id: number;
  owner_username: string;
  owner_avatar?: string;
  owner_firebase_uid?: string | null;
  collaborator_firebase_uids?: string[];
  name: string;
  description: string;
  visibility: 'public' | 'private';
  default_branch: string;
  language: string;
  topics: string | string[];
  forked_from_id: number | null;
  stars_count: number;
  forks_count: number;
  is_featured?: number | boolean;
  created_at: string;
  updated_at: string;
  is_starred?: number | boolean;
  is_bookmarked?: number | boolean;
  forked_from?: { name: string; owner_username: string } | null;
}

export interface RepoPermissions {
  isOwner: boolean;
  collabRole: 'read' | 'write' | 'admin' | null;
  canRead: boolean;
  canWrite: boolean;
  canAdmin: boolean;
}

export interface RepoBranch {
  id: number;
  name: string;
  created_from: string;
  created_at: string;
}

export interface RepoCollaborator {
  id: number;
  user_id: number;
  role: 'read' | 'write' | 'admin';
  status: 'pending' | 'accepted';
  username: string;
  display_name: string;
  avatar_url?: string;
  firebase_uid?: string | null;
  created_at: string;
}

export interface RepoFile {
  id?: number;
  path: string;
  content: string;
  language: string;
  updated_at?: string;
  restricted?: boolean;
}

export interface CommitRecord {
  id: number;
  repo_id: number;
  branch_name: string;
  hash: string;
  message: string;
  author_id: number | null;
  author_username: string | null;
  author_avatar?: string | null;
  snapshot_json: string;
  diff_summary: string;
  created_at: string;
}

export interface IssueRecord {
  id: number;
  number: number;
  title: string;
  body: string;
  status: 'open' | 'closed';
  labels: string[];
  author_username: string;
  author_avatar?: string;
  comments_count: number;
  created_at: string;
  comments: Array<{
    id: number;
    author_username: string;
    author_avatar?: string;
    body: string;
    created_at: string;
  }>;
}

export interface PullRequestDiff {
  path: string;
  status: 'added' | 'modified' | 'deleted';
  before: string;
  after: string;
}

export interface PullRequestRecord {
  id: number;
  number: number;
  title: string;
  body: string;
  source_branch: string;
  target_branch: string;
  status: 'open' | 'merged' | 'closed';
  author_username: string;
  author_avatar?: string;
  merged_by_username: string | null;
  created_at: string;
  diffs: PullRequestDiff[];
  comments: Array<{
    id: number;
    author_username: string;
    author_avatar?: string;
    body: string;
    created_at: string;
  }>;
}

export interface DiscussionRecord {
  id: number;
  number: number;
  title: string;
  body: string;
  category: string;
  author_username: string;
  author_avatar?: string;
  upvotes: number;
  created_at: string;
  comments: Array<{
    id: number;
    author_username: string;
    author_avatar?: string;
    body: string;
    created_at: string;
  }>;
}

export interface ActivityLogRecord {
  id: number;
  actor_username: string | null;
  actor_avatar?: string | null;
  action: string;
  target_type: string;
  target_name: string;
  details: string;
  created_at: string;
}

export interface NotificationRecord {
  id: number;
  type: string;
  title: string;
  body: string;
  link: string;
  is_read: number;
  created_at: string;
  actor_username: string | null;
  actor_avatar?: string | null;
  metadata: {
    inviteId?: number;
    role?: string;
    repoFullName?: string;
  };
}

export interface CollaboratorPresence {
  clientId: string;
  userId: number | null;
  username: string;
  displayName: string;
  avatarUrl?: string;
  color: string;
  activeFile: string | null;
  cursor: {
    line: number;
    col: number;
    offset: number;
    selectionEnd?: number;
  } | null;
}

export interface AiModelOption {
  id: string;
  label: string;
  description: string;
}

export interface RepoChatMessage {
  id: number | string;
  repo_id: number;
  branch_name: string;
  sender_id: number;
  sender_username: string;
  sender_display_name: string;
  sender_avatar?: string;
  message: string;
  created_at: string;
  source?: 'local' | 'firestore';
}

export interface ProfileSearchResult {
  id: number;
  username: string;
  display_name: string;
  banner_url: string;
  bio: string;
  headline?: string;
  skills?: string[];
  status_text?: string;
  location: string;
  website: string;
  is_admin?: boolean;
  is_root_admin?: boolean;
  created_at: string;
  followers_count: number;
  is_following: boolean;
  repositories: RepoSummary[];
}

export interface ChangelogEntry {
  id: number;
  version: string;
  title: string;
  summary: string;
  category: 'Feature' | 'Fix' | 'Improvement' | 'Security';
  items: string[];
  author_username: string;
  created_at: string;
}

export interface GlobalAnnouncement {
  id: number;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'alert' | 'success';
  is_active: boolean;
  created_by: string;
  created_at: string;
}

export interface AdminLogEntry {
  id: number;
  admin_username: string;
  action: string;
  target: string;
  details: string;
  created_at: string;
}
