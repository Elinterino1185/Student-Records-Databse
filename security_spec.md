# Security Specification: Tinawagan National High School Student Records Database

## 1. Data Invariants
1. **Zero Public Exposure**: Student permanent scholastic records (`/students/{studentId}`) contain personally identifiable information (LRN, full name, date of birth, sex). No unauthenticated or unapproved user may read, list, create, update, or delete any record.
2. **Verified Identity**: All read and write operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **RBAC Master Gate**: Only the bootstrapped Head Registrar Admin (`lino.interino3rd@gmail.com` with `email_verified == true`, or a UID in `/admins/{uid}`) and approved staff in `/staff/{uid}` may access `/students`, `/importLogs`, and read `/schoolConfig`.
4. **Admin-Only Configuration & Staff Management**: Only `isAdmin()` may modify `/schoolConfig/{configId}` (including `logoUrl`, strictly constrained to `<= 150000` chars and safe image base64 MIME prefix or empty string), approve/revoke `/staff/{staffUid}`, delete `/importLogs/{logId}`, or manage `/accessRequests/{requestUid}` decisions.
5. **Immutable Provenance & Strict Server Timestamps**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
6. **Strict Schema Enforcement**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)`. Every `update` validates `isValid[Entity](incoming())` AND restricts modified keys via `diff(existing()).affectedKeys().hasOnly(...)`.
7. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Student Read**: `GET /students/123456789012` with `auth = null` → `PERMISSION_DENIED`.
2. **Email Spoof Attack**: `LIST /students` with `email = 'lino.interino3rd@gmail.com'` and `email_verified = false` → `PERMISSION_DENIED`.
3. **Unauthorized Signed-In User Scraping**: `LIST /students` as verified random Gmail user not in `/staff` → `PERMISSION_DENIED`.
4. **Shadow Field Injection (Student Create)**: `CREATE /students/123456789012` with extra field `isVerified: true` → `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: `CREATE /students/123456789012` with `ownerId: "someone-else-uid"` → `PERMISSION_DENIED`.
6. **Self-Assigned Staff Role**: `CREATE /staff/{myUid}` by non-admin user → `PERMISSION_DENIED`.
7. **ID Poisoning Attack**: `CREATE /students/<150-char string>` or containing `$` / spaces → `PERMISSION_DENIED`.
8. **Value Poisoning on Update**: `UPDATE /students/123456789012` setting `sex: "Unknown"` or `lastName` to 500 chars → `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: `UPDATE /students/123456789012` changing `ownerId` or `createdAt` → `PERMISSION_DENIED`.
10. **Client-Forged Timestamp**: `CREATE /students/123456789012` with `createdAt` in the past/future (`!= request.time`) → `PERMISSION_DENIED`.
11. **Non-Admin Modifying School Config**: `UPDATE /schoolConfig/tinawagan` by a `records_clerk` staff member → `PERMISSION_DENIED`.
12. **PII Leak via Access Requests**: `GET /accessRequests/{otherUid}` by a non-admin user who does not own `{otherUid}` → `PERMISSION_DENIED`.

## 3. Verification Checklist
- Default-deny catch-all at top of `match /databases/{database}/documents`.
- All 6 collections from `firebase-blueprint.json` explicitly matched.
- No `incoming()` / `request.resource` used in `allow read` or `allow delete`.
- ESLint `@firebase/eslint-plugin-security-rules` clean with zero errors.
