/**
 * Verification specification for Dirty Dozen adversarial payloads against firestore.rules.
 * Every case asserts that unauthorized, spoofed, oversized, or schema-breaking mutations are rejected.
 */
export interface RuleTestAssertion {
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_ASSERTIONS: RuleTestAssertion[] = [
  {
    name: 'Blocks unauthenticated read of private user info',
    collectionPath: '/users/userA/private/info',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Blocks spoofed senderUid in repository chat message',
    collectionPath: '/repositories/repo_1/messages/msg_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { senderUid: 'victim_uid', text: 'spoofed' },
  },
  {
    name: 'Blocks shadow field injection on UserPublic create',
    collectionPath: '/users/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'userA', username: 'usera', displayName: 'User A', isAdmin: true },
  },
  {
    name: 'Blocks oversized chat message (> 2000 chars)',
    collectionPath: '/repositories/repo_1/messages/msg_2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { text: 'x'.repeat(2005) },
  },
  {
    name: 'Blocks path variable poisoning on repository ID',
    collectionPath: '/repositories/invalid..id/messages/msg_3',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Blocks forged client timestamp on message create',
    collectionPath: '/repositories/repo_1/messages/msg_4',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '1999-01-01T00:00:00Z' },
  },
  {
    name: 'Blocks changing immutable ownerUid on repository update',
    collectionPath: '/repositories/repo_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerUid: 'attacker_uid' },
  },
  {
    name: 'Blocks non-collaborator file write',
    collectionPath: '/repositories/repo_1/files/file_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Blocks read-only collaborator from modifying repo files',
    collectionPath: '/repositories/repo_1/files/file_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Blocks unverified email admin spoof',
    collectionPath: '/repositories/repo_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Blocks unbounded topics array (> 8 entries)',
    collectionPath: '/repositories/repo_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { topics: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] },
  },
  {
    name: 'Blocks deleting another user repository',
    collectionPath: '/repositories/repo_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
];
