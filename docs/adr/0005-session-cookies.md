<!--
ADR 0005: server-side sessions in HttpOnly, SameSite=Strict cookies; passwords hashed with Argon2id.
Why not JWTs in browser storage (the old app), and how sessions are revoked per device.
-->
# 0005: HttpOnly session cookies + Argon2id

**Status:** Accepted, 14 Dec 2026

## Context
The old app stored a JWT in `sessionStorage`. Any script running in the page (an XSS bug, a bad dependency) could read the token and use it from another device. JWTs also can't be revoked one device at a time without a server-side list anyway.

## Decision
- On login, the server creates a row in a `sessions` table and sets a random session ID in an **HttpOnly, Secure, SameSite=Strict** cookie.
- Sessions expire, and can be revoked per device or for all of a user's devices (for example after a password change).
- Passwords are hashed with **Argon2id** (`@node-rs/argon2`). Login is rate-limited per account and per IP.
- State-changing requests check the `Origin` header. With SameSite=Strict, this blocks CSRF.

## Consequences
- ✅ Page scripts can't read the session. A lost phone is cut off by deleting its session.
- ✅ This fits the "Devices" page (one session per paired device).
- ⚠️ Every request does one indexed lookup in `sessions`. That is negligible with SQLite.
