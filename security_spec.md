# Security Specification (`gitpixel` Firestore Rules)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path returns `PERMISSION_DENIED`.
2. **PII Isolation**: Private user data (`email`, `theme`) lives in `/users/{userId}/private/{docId}` and is readable/writable only by `request.auth.uid == userId`.
3. **Identity Integrity**: Every document creation binds `uid` / `ownerUid` / `senderUid` / `authorUid` / `updatedByUid` to `request.auth.uid`.
4. **Master Gate on Repositories**: Access to `/repositories/{repoId}` subcollections (`files`, `commits`, `messages`) validates parent repository existence and membership (`ownerUid` or `collaborators/{uid}` role) for writes/single-doc reads, and evaluates `resource.data` directly on `list` queries without `get()`/`exists()`.
5. **Immutable Fields & Temporal Integrity**: `createdAt`, `ownerUid`, `repoKey`, `senderUid`, and `repoId` are immutable on update; `createdAt` and `updatedAt` must equal `request.time`.
6. **Admin Override**: Bootstrapped verified admin (`baraganjake@gmail.com` with `email_verified == true`) is included where administrative governance applies.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/{userId}/private/info` -> `PERMISSION_DENIED`.
2. Spoofed `senderUid` in `/repositories/{repoId}/messages/{messageId}` -> `PERMISSION_DENIED`.
3. Shadow field `isAdmin: true` injected on `/users/{userId}` create -> `PERMISSION_DENIED`.
4. Overlong `text` (> 2000 chars) on chat message -> `PERMISSION_DENIED`.
5. Poisoned `repoId` with invalid characters (`../evil`) -> `PERMISSION_DENIED`.
6. Client-forged `createdAt` timestamp not equal to `request.time` -> `PERMISSION_DENIED`.
7. Non-owner changing `ownerUid` on `/repositories/{repoId}` update -> `PERMISSION_DENIED`.
8. Non-collaborator writing `/repositories/{repoId}/files/{fileId}` on another user's repo -> `PERMISSION_DENIED`.
9. Read-only collaborator attempting file write on `/repositories/{repoId}/files/{fileId}` -> `PERMISSION_DENIED`.
10. Unverified email spoofing admin email (`email_verified: false`) -> `PERMISSION_DENIED`.
11. Unbounded `topics` array (> 8 items) on `/repositories/{repoId}` -> `PERMISSION_DENIED`.
12. Deleting another user's chat message or repository -> `PERMISSION_DENIED`.
