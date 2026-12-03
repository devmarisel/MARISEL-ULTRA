# MARISEL-X ULTRA — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Strict Identity Ownership**: Every document in `/users/{userId}`, `/users/{userId}/private/{docId}`, and `/bookmarks/{bookmarkId}` belongs strictly to the authenticated verified user whose `request.auth.uid` matches `userId` / `ownerId`.
2. **Zero Client Role Escalation**: Clients cannot create or mutate `/admins/{adminId}` and cannot inject `role`, `isAdmin`, or `verified` shadow fields into any collection.
3. **PII Split Isolation**: Email addresses live exclusively in `/users/{userId}/private/{docId}` and are readable only by the owner (`request.auth.uid == userId`) or verified super admin.
4. **Immutable Ownership & Creation Timestamps**: `uid`, `ownerId`, and `createdAt` can never be mutated on update; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
5. **Terminal State Locking**: Once a bookmark reaches `status == 'archived'`, non-admin clients cannot re-open or modify it.
6. **Path Variable & Payload Size Hardening**: Every document ID matches `^[a-zA-Z0-9_\\-]+$` with length `<= 128`, and every string enforces explicit `.size()` boundaries matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Rejected Payloads (`PERMISSION_DENIED`)
1. Unauthenticated read or write to `/users/u1` or `/bookmarks/b1`.
2. Authenticated user with `email_verified: false` creating `/bookmarks/b1`.
3. Identity spoofing: user `alice` creating `/bookmarks/b1` with `ownerId: "bob"`.
4. Shadow field injection: creating `/users/alice` with extra field `isAdmin: true` or `role: "admin"`.
5. Oversized ID poisoning: writing `/bookmarks/<200-char-junk-id>` or invalid punctuation `/bookmarks/b1$drop`.
6. Oversized payload DoW: creating `/bookmarks/b1` with `title` length > 120 or `notes` length > 500.
7. Invalid enum injection: setting `preferredAccent: "neon-pink"` or `status: "deleted"`.
8. Forged timestamp: creating `/bookmarks/b1` with client-supplied `createdAt` instead of `request.time`.
9. Cross-user PII snooping: user `bob` reading `/users/alice/private/info`.
10. Unscoped query scraping: listing `/bookmarks` without `where("ownerId", "==", uid)`.
11. Post-archive mutation: user `alice` updating a bookmark whose existing `status` is `'archived'`.
12. Owner hijack on update: updating `/bookmarks/b1` to change `ownerId` or `createdAt`.
