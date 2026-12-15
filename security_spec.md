# Security Specification — BCN Chainat 3D Computer Lab

## 1. Data Invariants
1. **Identity Integrity**: A student profile `/students/{userId}` can only be created, read, or updated by the authenticated verified owner (`request.auth.uid == userId`) or an Admin.
2. **Station Slot Bounds**: Station IDs are strictly bounded to `^stn-(0[1-9]|[1-4][0-9]|5[0-6])$` (`stationNumber` 1–56, `row` 1–7, `seatInRow` 1–8) inside `labId == 'bcn-comp-lab-1'`.
3. **Atomic Check-In / Check-Out**:
   - A student cannot mark a station `occupied` without atomically creating an `active` `UsageLog` pointing to the same `stationId` and `request.auth.uid`.
   - A student cannot hijack an `occupied` or `maintenance` station (`existing().status == 'available'` is required for check-in).
   - A student can only check out of a station where `existing().occupiedByUid == request.auth.uid`, and must atomically mark the linked `UsageLog` as `completed`.
4. **PII Isolation & Query Enforcement**:
   - `students` and `usage_logs` contain student PII (`email`, `studentCode`, `studentName`). Both `get` and `list` enforce `resource.data.userId == request.auth.uid` (or `userId == request.auth.uid`) unless `isAdmin()`.
   - `admins` collection is never writable from client SDKs; admin privileges require an `admins/{uid}` document or verified runtime admin email (`yutdhna@bcnchainat.ac.th` with `email_verified == true`).
5. **Terminal State Locking & Immutability**:
   - Completed `UsageLog` records (`status == 'completed'`) cannot be reopened or modified by non-admins.
   - `createdAt`, `checkInAt`, `userId`, and `stationId` are immutable after creation.
   - All server timestamps (`createdAt`, `updatedAt`, `checkInAt`, `checkOutAt`) must equal `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `/stations` or write `/usage_logs` with `request.auth == null`.
2. **Unverified Email Spoofing**: Admin email `yutdhna@bcnchainat.ac.th` with `email_verified: false` attempting to list all `/usage_logs`.
3. **Identity Spoofing on Profile**: User A (`uidA`) creating `/students/uidB` or setting `uid: "uidB"`.
4. **Shadow Field Injection**: Creating `/students/uidA` with extra ghost field `isAdmin: true`.
5. **ID Poisoning**: Creating `/usage_logs/` with invalid ID `../../../etc/passwd` or > 128 chars.
6. **Station Hijack**: User B checking into `stn-05` while `existing().status == 'occupied'` by User A.
7. **Orphan Station Occupy**: Updating `stn-05` to `occupied` without creating the linked `/usage_logs/{currentLogId}` in the same atomic batch.
8. **Orphan Usage Log**: Creating `/usage_logs/log1` without atomically updating `/stations/{stationId}` to `occupied`.
9. **Unauthorized Checkout**: User B attempting to check out `stn-05` currently occupied by User A.
10. **Terminal State Mutation**: Student modifying `durationMinutes` or `status` of a `completed` `UsageLog`.
11. **Timestamp Forgery**: Student passing a backdated `checkInAt` timestamp instead of `request.time`.
12. **Blanket List Scraping**: Non-admin student querying `/usage_logs` without `where('userId', '==', uid)` or querying `/students`.
