import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type { CommitRecord, RepoFile, RepoSummary, User } from '../types';

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return clean || 'item';
}

function sanitizeUsername(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 30);
  return clean.length >= 2 ? clean : `u_${clean || 'dev'}`;
}

function safeUrlField(url: string | undefined): string {
  if (!url) return '';
  return url.length <= 2000 ? url : '';
}

export function toFirestoreRepoId(repoId: number): string {
  return `repo_${repoId}`;
}

export function toFirestoreFileId(branchName: string, path: string): string {
  const raw = `${branchName}:${path}`;
  let hex = '';
  for (let i = 0; i < raw.length; i++) {
    hex += raw.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return `f_${hex.slice(0, 120)}`;
}

export async function syncUserProfileToFirestore(
  appUser: User,
  theme: 'light' | 'dark'
): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;

  const uid = sanitizeId(fbUser.uid);
  const publicRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'info');

  try {
    const snap = await getDoc(publicRef);
    const payload = {
      uid,
      username: sanitizeUsername(appUser.username),
      displayName: (appUser.display_name || appUser.username || 'Developer').slice(0, 60),
      avatarUrl: safeUrlField(appUser.avatar_url),
      bannerUrl: safeUrlField(appUser.banner_url),
      bio: (appUser.bio || '').slice(0, 300),
      location: (appUser.location || '').slice(0, 80),
      website: (appUser.website || '').slice(0, 200),
      updatedAt: serverTimestamp(),
      ...(snap.exists() ? {} : { createdAt: serverTimestamp() }),
    };
    await setDoc(publicRef, payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`, true);
  }

  try {
    await setDoc(
      privateRef,
      {
        uid,
        email: (fbUser.email || '').slice(0, 200),
        theme,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/info`, true);
  }
}

export async function syncThemeToFirestore(theme: 'light' | 'dark'): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const uid = sanitizeId(fbUser.uid);
  try {
    await setDoc(
      doc(db, 'users', uid, 'private', 'info'),
      {
        uid,
        email: (fbUser.email || '').slice(0, 200),
        theme,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/info`, true);
  }
}

export async function syncRepositoryToFirestore(
  repo: RepoSummary,
  isOwner: boolean,
  allowedFirebaseUids: string[]
): Promise<string | null> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return null;

  const repoKey = toFirestoreRepoId(repo.id);
  const repoRef = doc(db, 'repositories', repoKey);
  const ownerUid = sanitizeId(repo.owner_firebase_uid || (isOwner ? fbUser.uid : ''));
  if (!ownerUid || ownerUid === 'item') return null;

  const allowedSet = new Set<string>([ownerUid]);
  for (const u of allowedFirebaseUids) {
    if (u) allowedSet.add(sanitizeId(u));
  }
  const allowedUids = Array.from(allowedSet).slice(0, 50);

  try {
    const snap = await getDoc(repoRef);
    if (!snap.exists() && isOwner) {
      await setDoc(repoRef, {
        repoKey,
        ownerUid,
        ownerUsername: sanitizeUsername(repo.owner_username),
        ownerAvatar: safeUrlField(repo.owner_avatar),
        name: (repo.name || 'repo').slice(0, 64),
        description: (repo.description || '').slice(0, 300),
        visibility: repo.visibility,
        defaultBranch: (repo.default_branch || 'main').slice(0, 64),
        language: (repo.language || 'TypeScript').slice(0, 40),
        topics: Array.isArray(repo.topics)
          ? repo.topics.slice(0, 8).map((t) => String(t).slice(0, 40))
          : [],
        allowedUids,
        starsCount: Math.max(0, Math.trunc(repo.stars_count || 0)),
        forksCount: Math.max(0, Math.trunc(repo.forks_count || 0)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.exists() && isOwner) {
      await setDoc(
        repoRef,
        {
          ownerAvatar: safeUrlField(repo.owner_avatar),
          name: (repo.name || 'repo').slice(0, 64),
          description: (repo.description || '').slice(0, 300),
          visibility: repo.visibility,
          defaultBranch: (repo.default_branch || 'main').slice(0, 64),
          language: (repo.language || 'TypeScript').slice(0, 40),
          topics: Array.isArray(repo.topics)
            ? repo.topics.slice(0, 8).map((t) => String(t).slice(0, 40))
            : [],
          allowedUids,
          starsCount: Math.max(0, Math.trunc(repo.stars_count || 0)),
          forksCount: Math.max(0, Math.trunc(repo.forks_count || 0)),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
    return repoKey;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `repositories/${repoKey}`, true);
    return null;
  }
}

export async function syncRepoFileToFirestore(params: {
  repo: RepoSummary;
  branchName: string;
  filePath: string;
  content: string;
  language: string;
  username: string;
  allowedFirebaseUids: string[];
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const repoKey = toFirestoreRepoId(params.repo.id);
  const ownerUid = sanitizeId(params.repo.owner_firebase_uid || fbUser.uid);
  const allowedUids = Array.from(
    new Set([ownerUid, ...params.allowedFirebaseUids.filter(Boolean).map(sanitizeId)])
  ).slice(0, 50);

  const fileId = toFirestoreFileId(params.branchName, params.filePath);
  const fileRef = doc(db, 'repositories', repoKey, 'files', fileId);

  try {
    const repoSnap = await getDoc(doc(db, 'repositories', repoKey));
    if (!repoSnap.exists()) return;
    await setDoc(
      fileRef,
      {
        path: params.filePath.slice(0, 240),
        branchName: params.branchName.slice(0, 64),
        content: params.content.slice(0, 400000),
        language: (params.language || 'plaintext').slice(0, 40),
        repoVisibility: params.repo.visibility,
        repoOwnerUid: repoSnap.data()?.ownerUid || ownerUid,
        allowedUids,
        updatedByUid: sanitizeId(fbUser.uid),
        updatedByUsername: sanitizeUsername(params.username),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `repositories/${repoKey}/files/${fileId}`, true);
  }
}

export async function syncCommitToFirestore(params: {
  repo: RepoSummary;
  commit: CommitRecord;
  username: string;
  allowedFirebaseUids: string[];
}): Promise<void> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return;
  const repoKey = toFirestoreRepoId(params.repo.id);
  const commitId = sanitizeId(`c_${params.commit.id}_${params.commit.hash}`);
  try {
    const repoSnap = await getDoc(doc(db, 'repositories', repoKey));
    if (!repoSnap.exists()) return;
    const ownerUid = String(repoSnap.data()?.ownerUid || fbUser.uid);
    const allowedUids = Array.from(
      new Set([ownerUid, ...params.allowedFirebaseUids.filter(Boolean).map(sanitizeId)])
    ).slice(0, 50);

    await setDoc(doc(db, 'repositories', repoKey, 'commits', commitId), {
      branchName: params.commit.branch_name.slice(0, 64),
      hash: params.commit.hash.slice(0, 40),
      message: (params.commit.message || 'Update').slice(0, 240),
      authorUid: sanitizeId(fbUser.uid),
      authorUsername: sanitizeUsername(params.username),
      diffSummary: (params.commit.diff_summary || '').slice(0, 200),
      repoVisibility: params.repo.visibility,
      repoOwnerUid: ownerUid,
      allowedUids,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `repositories/${repoKey}/commits/${commitId}`, true);
  }
}

export interface FirestoreChatMsg {
  id: string;
  repoId: string;
  branchName: string;
  senderUid: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatar?: string;
  text: string;
  createdAtMs: number;
}

export function subscribeRepoChatMessages(params: {
  repo: RepoSummary;
  onMessages: (messages: FirestoreChatMsg[]) => void;
  onError?: (err: Error) => void;
}): Unsubscribe | null {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return null;

  const repoKey = toFirestoreRepoId(params.repo.id);
  const colRef = collection(db, 'repositories', repoKey, 'messages');

  // Query filters must match Firestore list rules without requiring composite indexes (no orderBy).
  const q =
    params.repo.visibility === 'public'
      ? query(colRef, where('repoVisibility', '==', 'public'))
      : query(colRef, where('allowedUids', 'array-contains', fbUser.uid));

  return onSnapshot(
    q,
    (snapshot) => {
      const list: FirestoreChatMsg[] = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.createdAt as { toMillis?: () => number } | undefined;
        return {
          id: d.id,
          repoId: String(data.repoId || repoKey),
          branchName: String(data.branchName || 'main'),
          senderUid: String(data.senderUid || ''),
          senderUsername: String(data.senderUsername || ''),
          senderDisplayName: String(data.senderDisplayName || ''),
          senderAvatar: data.senderAvatar ? String(data.senderAvatar) : '',
          text: String(data.text || ''),
          createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
        };
      });
      list.sort((a, b) => a.createdAtMs - b.createdAtMs);
      params.onMessages(list);
    },
    (err) => {
      const info = handleFirestoreError(
        err,
        OperationType.LIST,
        `repositories/${repoKey}/messages`,
        true
      );
      params.onError?.(new Error(info.error));
    }
  );
}

export async function sendChatMessageToFirestore(params: {
  repo: RepoSummary;
  branchName: string;
  sender: User;
  text: string;
  allowedFirebaseUids: string[];
}): Promise<boolean> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified) return false;
  const repoKey = toFirestoreRepoId(params.repo.id);

  try {
    const repoSnap = await getDoc(doc(db, 'repositories', repoKey));
    if (!repoSnap.exists()) {
      return false;
    }
    const repoOwnerUid = String(repoSnap.data()?.ownerUid || params.repo.owner_firebase_uid || '');
    if (!repoOwnerUid) return false;

    const allowedUids = Array.from(
      new Set([
        repoOwnerUid,
        sanitizeId(fbUser.uid),
        ...params.allowedFirebaseUids.filter(Boolean).map(sanitizeId),
      ])
    ).slice(0, 50);

    await addDoc(collection(db, 'repositories', repoKey, 'messages'), {
      repoId: repoKey,
      branchName: params.branchName.slice(0, 64),
      senderUid: sanitizeId(fbUser.uid),
      senderUsername: sanitizeUsername(params.sender.username),
      senderDisplayName: (params.sender.display_name || params.sender.username).slice(0, 60),
      senderAvatar: safeUrlField(params.sender.avatar_url),
      text: params.text.trim().slice(0, 2000),
      repoVisibility: params.repo.visibility,
      repoOwnerUid,
      allowedUids,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `repositories/${repoKey}/messages`, true);
    return false;
  }
}
