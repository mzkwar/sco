/**
 * Verification specification test cases for firestore.rules
 * Validates that Dirty Dozen payloads are rejected and legitimate Admin operations succeed.
 */
export interface RulesTestCase {
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_RULE_TESTS: RulesTestCase[] = [
  {
    name: '1. Unauthenticated create on /schools rejected',
    operation: 'create',
    path: '/schools/sch-99',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Non-admin authenticated create on /schools rejected',
    operation: 'create',
    path: '/schools/sch-99',
    auth: { uid: 'user1', email: 'other@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Email spoofing with email_verified=false rejected',
    operation: 'update',
    path: '/schools/sch-01',
    auth: { uid: 'spoof', email: 'mzk.old28@gmail.com', email_verified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Shadow ghost field injection rejected by hasOnly()',
    operation: 'create',
    path: '/schools/sch-99',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { id: 'sch-99', isAdmin: true },
  },
  {
    name: '5. Client-forged updatedAt timestamp rejected',
    operation: 'update',
    path: '/schools/sch-01',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { updatedAt: '1970-01-01T00:00:00.000Z' },
  },
  {
    name: '6. More than 2 photos rejected by photos.size() <= 2',
    operation: 'update',
    path: '/schools/sch-01',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { photos: ['/uploads/a.webp', '/uploads/b.webp', '/uploads/c.webp'] },
  },
  {
    name: '7. External/XSS photo URL rejected by regex guard',
    operation: 'update',
    path: '/schools/sch-01',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { photos: ['javascript:alert(1)'] },
  },
  {
    name: '8. Path ID poisoning rejected by isValidId()',
    operation: 'create',
    path: '/schools/bad id with spaces!',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Oversized school name (>160 chars) rejected',
    operation: 'update',
    path: '/schools/sch-01',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { name: 'a'.repeat(161) },
  },
  {
    name: '10. Invalid status enum rejected',
    operation: 'update',
    path: '/schools/sch-01',
    auth: { uid: 'admin1', email: 'mzk.old28@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    payload: { status: 'hacked' },
  },
  {
    name: '11. Self privilege escalation into /admins rejected',
    operation: 'create',
    path: '/admins/attacker',
    auth: { uid: 'attacker', email: 'attacker@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Reading /admins list as non-admin rejected',
    operation: 'list',
    path: '/admins',
    auth: { uid: 'user1', email: 'other@gmail.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
