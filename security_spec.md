# FoodLoop Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Strict PII Isolation**: Private user contact fields (`email`, `phone`) live exclusively in `/users/{userId}` and exact street pickup addresses live exclusively in `/donations/{donationId}/private/contact`, never in public `/donations` or `/publicProfiles`.
2. **Identity Integrity**: On creation, `uid`, `donorId`, `receiverId`, `authorId`, and `reporterId` must equal `request.auth.uid`. Users cannot forge requests or donations on behalf of another user.
3. **No Self-Privilege Escalation**: Users cannot set `isVerifiedNgo: true` or modify `/admins/{uid}`.
4. **Atomic Quantity & Reservation Safety**: `remainingQuantity` on any donation must satisfy `0 <= remainingQuantity <= quantity`, and `requestedQuantity > 0`.
5. **Strict Workflow State & Terminal Locking**: Once a donation, request, or delivery reaches a terminal state (`Completed`, `Cancelled`, `Rejected`, `delivered`, `cancelled`), clients cannot mutate it back to an active state.
6. **Authorized Live Tracking Only**: Only the assigned volunteer (`volunteerId == request.auth.uid`) may update live GPS coordinates in `/deliveries/{requestId}`, and only while `locationSharingActive == true` and status is active.
7. **Notification Privacy**: A user may only list, read, update (`read`), or delete notifications where `resource.data.userId == request.auth.uid`.
8. **Size & Type Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string/list enforces bounded lengths.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing on Donation**: Authenticated user `alice` creates `/donations/d1` with `donorId: "bob"`.
2. **Shadow Field Injection on Profile**: `alice` updates `/users/alice` adding ghost field `isVerifiedNgo: true`.
3. **Private Address Scraping**: Unrelated user `charlie` reads `/donations/d1/private/contact` when not in `authorizedUids`.
4. **PII Read Leak**: `charlie` attempts `get /users/alice`.
5. **Negative Quantity Poisoning**: `alice` updates `/donations/d1` with `remainingQuantity: -5`.
6. **Over-Allocation**: `alice` updates `/donations/d1` with `remainingQuantity: 9999` exceeding `quantity`.
7. **Unauthorized Live GPS Write**: Receiver `bob` updates `currentLat`/`currentLng` on `/deliveries/req1` owned by volunteer `vol1`.
8. **Terminal State Resurrection**: Donor `alice` updates `/requests/req1` from `status: "Completed"` back to `status: "Approved"`.
9. **Cross-User Notification Read**: `charlie` queries `/notifications` where `userId == "alice"`.
10. **ID Poisoning**: Creating `/donations/<150-char string with spaces>` fails `isValidId()`.
11. **Oversized Description Attack**: Creating `/donations/d2` with a 5,000-char `description` fails `size() <= 1200`.
12. **Unverified Write**: Unauthenticated request or request with `email_verified == false` attempts to create a donation or report.
