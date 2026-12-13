# Security Specification — Al-Batha FTTH Schools Portal

## 1. Data Invariants
1. Every document in `schools/{schoolId}` must have a valid alphanumeric/hyphen/underscore `id` (`<= 128` chars) matching `schoolId`.
2. Only verified Admins (`request.auth.token.email_verified == true` AND either `request.auth.token.email == 'mzk.old28@gmail.com'` or an existing document at `/admins/$(request.auth.uid)`) can `create`, `update`, or `delete` schools, `admins`, or `meta`.
3. Every `School` write must satisfy `isValidSchool(incoming())`: strict `keys().hasAll(...)` and `keys().hasOnly(...)` checks, bounded string sizes, `status in ['completed', 'in_progress', 'pending']`, `photos` array strictly `<= 2` items matching `^/uploads/[a-zA-Z0-9._\\-]+$`, and `updatedAt == request.time`.
4. Public users (`allow get, list` on `/schools`) have read-only access to published school cards and NEVER gain write access or access to admin-only KML suggestion computations or `/admins` / `/meta` collections.
5. `admins/{adminUid}` prevents self-assigned privilege escalation (`create`/`update` requires existing `isAdmin()`).

## 2. Dirty Dozen Attack Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated `create` on `/schools/sch-99` -> Denied (`isAdmin()` requires signed-in verified admin).
2. Signed-in non-admin user (`other@gmail.com`) `create` on `/schools/sch-99` -> Denied.
3. Unverified email spoofing (`mzk.old28@gmail.com` with `email_verified: false`) `update` on `/schools/sch-01` -> Denied.
4. Shadow/ghost field injection (`{ ...validSchool, isAdmin: true }`) -> Denied (`hasOnly` check rejects extra keys).
5. Client-forged timestamp (`updatedAt: new Date(0)`) -> Denied (`updatedAt == request.time` fails).
6. Oversized `photos` array (3 photo URLs) -> Denied (`photos.size() <= 2` fails).
7. External/XSS `photos` entry (`['javascript:alert(1)']`) -> Denied (`matches('^/uploads/[a-zA-Z0-9._\\-]+$')` fails).
8. Path ID poisoning (`/schools/invalid id with spaces!`) -> Denied (`isValidId(schoolId)` fails).
9. Oversized string payload (`name` > 160 chars or `notes` > 500 chars) -> Denied.
10. Invalid `status` enum (`status: 'hacked'`) -> Denied.
11. Privilege escalation (`create` on `/admins/<attackerUid>` by non-admin) -> Denied.
12. Reading `/admins` list as non-admin -> Denied.
