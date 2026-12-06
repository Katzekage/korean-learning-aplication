# Firestore Security Specification

## 1. Data Invariants
1. **Owner-Only PII Isolation (`/users/{userId}`)**: A user document contains the user's `email` and may only be read, created, or updated by the verified authenticated owner (`request.auth.uid == userId`). Blanket `list` queries on `/users` are strictly denied.
2. **Master Gate on Subcollections (`/users/{userId}/progress/{docId}` & `/users/{userId}/friends/{friendId}`)**: Subcollection documents may only be created, read, or updated by the verified owner after verifying the parent `/users/{userId}` document exists.
3. **Unique Username Reservations (`/usernames/{username}`)**: Each lowercase handle (`^[a-z0-9_]{3,20}$`) maps exclusively to a single `uid` with zero PII. Single-document `get` is permitted for authenticated users to look up friends by username; `list` queries are strictly denied (`false`). Claims are immutable (`update: false`) and atomically bound to `/users/{uid}` and `/leaderboard/{uid}` via `getAfter`.
4. **30-Day Name & Username Cooldowns**: Once set by a user, both `displayName` and `username` enforce a server-side 30-day cooldown (`request.time >= existing().*UpdatedAt + duration.value(30, 'd')`) on `/users/{userId}` using server-validated `request.time` timestamps.
5. **Public Non-PII Leaderboard & Profiles (`/leaderboard/{userId}`)**: Leaderboard documents contain zero PII (`uid`, `displayName`, `username`, `photoUrl`, `totalXP`, `cefrLevel`, `masteredWords`, `learnedWords`, `purpleWords`, `legendaryWords`, `ascendantWords`, `completedChapters`, `ascendantChapters`, `currentChapter`, `dailyStreak`, `lastActiveDate`, `weeklyXP`, `weekKey`, `isOnline`, `lastSeenAt`, `createdAt`, `updatedAt`). Authenticated users may read and list bounded leaderboard entries (max 50), while only the verified owner may write their own entry or presence heartbeat (`isOnline` boolean and server-validated `lastSeenAt`).

## 2. Adversarial ("Dirty Dozen") Payloads
1. Unauthenticated read on `/leaderboard/{uid}` or `/usernames/{username}` -> `PERMISSION_DENIED`
2. Authenticated non-owner `get` on `/users/{otherUid}` or `/users/{otherUid}/friends/{fid}` -> `PERMISSION_DENIED`
3. Authenticated `list` on `/users` or `/usernames` -> `PERMISSION_DENIED`
4. Create `/users/{uid}` with `email_verified: false` -> `PERMISSION_DENIED`
5. Claim `/usernames/{taken}` already owned by another user or `update` existing claim -> `PERMISSION_DENIED`
6. Change `displayName` or `username` on `/users/{uid}` before 30 days have elapsed since `displayNameUpdatedAt` / `usernameUpdatedAt` -> `PERMISSION_DENIED`
7. Forge `usernameUpdatedAt` or `displayNameUpdatedAt` to an old date while changing `username` or `displayName` -> `PERMISSION_DENIED`
8. Create `/users/{uid}` with invalid `username` (uppercase, spaces, < 3 chars, or > 20 chars) -> `PERMISSION_DENIED`
9. Create `/users/{uid}/friends/{uid}` (self-friend) or pointing to non-existent `/leaderboard/{friendId}` -> `PERMISSION_DENIED`
10. Create `/leaderboard/{uid}` with shadow ghost field (`isAdmin: true`) or invalid `totalXP: 9999999` or non-boolean `isOnline: "yes"` -> `PERMISSION_DENIED`
11. Update `/leaderboard/{uid}` attempting to mutate immutable `createdAt` or `uid`, or forge `lastSeenAt` to a past timestamp -> `PERMISSION_DENIED`
12. Create `/users/{uid}/progress/vocab` or `/users/{uid}/friends/{fid}` when parent `/users/{uid}` does not exist -> `PERMISSION_DENIED`
