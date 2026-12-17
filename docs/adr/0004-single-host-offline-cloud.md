<!--
ADR 0004: one host PC holds the main database and is the only writer; other devices join it.
Why not sync or multi-master, and what replicas and recovery look like.
-->
# 0004: One host PC is the only writer ("offline cloud")

**Status:** Accepted, 14 Dec 2026

## Context
Offices often have Wi-Fi but no reliable internet, and many owners don't want salary data on someone else's servers. Several people use the app at the same time: HR on a PC, the owner on a laptop, employees on phones.
Payroll and leave balances must never be counted twice.

## Decision
- **One main database on one host PC.** Every other device is a client over the office Wi-Fi (HTTPS with a local certificate authority).
- Devices join by **QR scan**, **mDNS auto-discovery** or a **typed join code**. An Admin approves each one, and can revoke each one.
- **No peer-to-peer merging.** Phones may queue simple actions offline (check-in, leave request) with unique IDs. Money actions only run live on the host.
- **Copies for safety:** sealed, encrypted replicas on other office PCs + an encrypted backup on a registered USB drive. A replica can be promoted only when the old host is offline.
- Employees' devices never receive the database, keys or backups.

## Consequences
- ✅ One source of truth, so no merge conflicts, no double pay and no overspent leave.
- ✅ Works with no internet. Data never leaves the building.
- ✅ A dead or stolen PC is survivable (replica promotion, USB restore, printed recovery kit).
- ⚠️ When the host is off, other devices can only read cached pages and queue the simple actions. Accepted for an office setting.
- ⚠️ Details and threat model: [OFFLINE_CLOUD.md](../OFFLINE_CLOUD.md).

## Alternatives considered
- **Multi-master sync (CRDTs):** conflicts in money and balances can't be merged automatically and safely.
- **A hosted cloud:** needs internet and puts data outside the office, which goes against the product's promise.
