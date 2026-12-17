<!--
The "offline cloud": one host PC serves phones and laptops over the office Wi-Fi, no internet.
Who uses it, how, the use-case list for the report, limitations and what is built so far.
-->
# PeoplePay360 Local Cloud: how it works, who uses it, use cases

## 1. What "offline cloud" means here

PeoplePay360 runs as a **private cloud inside the office**. It needs no internet
and no hosting company.

- **One PC is the main PC (the "host").** It runs PeoplePay360.exe and keeps the
  only database (a SQLite file in `%LOCALAPPDATA%\PeoplePay360`).
- **Every other device is just a browser.** Laptops, phones and tablets on the
  same Wi-Fi open the host's address (for example `http://192.168.1.20:8000`)
  or scan its QR code. Nothing is installed on them.
- **It feels like a cloud app** (log in from any device, everyone sees the same
  data in real time), but the "cloud" is a PC in the office.

```
            Office Wi-Fi / phone hotspot (no internet needed)
   ┌───────────────────────────────────────────────────────────┐
   │                                                           │
   │   MAIN PC (Host mode)                                     │
   │   PeoplePay360.exe                                        │
   │   ├─ web server (FastAPI) :8000  ◄──── browsers connect   │
   │   ├─ database (SQLite, one file)                          │
   │   ├─ uploads (employee documents)                         │
   │   └─ backups (daily zip, last 30)                         │
   │          ▲              ▲                ▲                │
   │          │              │                │                │
   │     HR laptop      Owner's phone    Employee phones       │
   │     (browser)      (browser)        (browser)             │
   └───────────────────────────────────────────────────────────┘
```

### Two modes

| Mode | Who can open it | When to use |
|---|---|---|
| **Solo** | Only the main PC (`127.0.0.1`) | One person does HR and payroll: a small shop owner or a single accountant |
| **Host** | Any device on the same Wi-Fi | A team: HR, a payroll manager and employees use it together |

### Rooms = organizations

One main PC can hold several organizations ("rooms"). Each room has its own
employees, payroll and Admin. A new person joins a room like this:

1. They open the host address on their device and choose **Join a room**.
2. They pick the room, type the **6-character join code** the Admin gave them,
   and enter their name, email and password.
3. The room's Admin sees the request and **approves it with a role** (Admin, HR
   Manager, Payroll Manager or User), or rejects it.
4. They can now log in. They see only what their role allows.

### Why one main database and no sync between PCs

If two PCs each kept a copy and edited offline, then synced later:

- Both could run **the same month's payroll**, so salaries get paid twice.
- Both could approve leave, so an employee **spends more leave than they have**.
- Merging those conflicts automatically is unsafe for money.

With one main database every action happens in one place, in order, so these
conflicts cannot happen. This is a deliberate design choice: be ready to explain
it in the viva.

---

## 2. Who uses this type of software

HR and payroll software is used by any organization that pays people every
month. PeoplePay360's offline design suits organizations that:

- have **unreliable or expensive internet** (small towns, factories, sites),
- **don't want salary data on someone else's server** (privacy, owner preference),
- **can't pay a monthly fee per employee** for cloud HR software,
- have **10 to 200 employees**: too many for an Excel sheet, too small for an
  enterprise HR system.

| Organization | Typical size | Why the offline version fits |
|---|---|---|
| Small manufacturing unit or workshop | 20–150 | Workers on shifts, attendance matters, internet is often weak |
| Retail shops or a small chain | 10–60 | Owner wants payroll on their own PC; staff check payslips on phones |
| Clinic, nursing home, diagnostic lab | 15–80 | Shifts and leave, sensitive staff data stays in-house |
| School or coaching institute | 20–100 | Teaching and admin staff, holiday calendar, monthly salary |
| CA / accounting firm | 5–30 staff | Runs payroll **for client companies**: one room per client |
| NGO or trust | 10–50 | Low budget, grant-based salaries, often in rural areas |
| Construction or project site office | 20–200 | No fixed internet; runs on a laptop with a phone hotspot |
| Hotel or restaurant | 15–80 | Shifts, overtime, frequent joining and leaving |

### The people inside the organization (roles)

| Role | Usually | What they do in PeoplePay360 |
|---|---|---|
| **Admin** | Owner, director | Sets up the company, approves who joins, manages roles, sees audit log, backups and sharing |
| **HR Manager** | HR executive, office manager | Employees, contracts, schedules, attendance, leave approvals, recruitment, onboarding, documents |
| **HR Payroll Manager** | Accountant, payroll executive | Salary structures and rules, payruns, payslips, payments, payroll reports |
| **User (Employee)** | Every staff member | Check in and out, apply for leave, view payslips and salary, upload documents, notifications |

---

## 3. How users use it

### A. Setup day (done once, by the Admin)

1. Install PeoplePay360 on the main PC (the office PC that stays on).
2. Open it. The first screen is **Sign up**: create the organization (the room)
   and the Admin account.
3. Add departments, designations, locations and working schedules.
4. Create a salary structure (or use "India Standard" with PF, ESI, PT and TDS).
5. Add employees and their contracts.
6. Switch to **Host mode**. Allow the Windows Firewall prompt for **Private
   networks**.
7. Turn on sharing. Put the **QR code and join code** on the notice board or
   send them on the staff WhatsApp group.

### B. Every day

| Who | What they do | Where |
|---|---|---|
| Employee | Scans the QR or opens the bookmark, logs in, **checks in** in the morning and **checks out** in the evening | Their phone |
| Employee | **Applies for leave**, checks leave balance and notifications | Their phone |
| HR Manager | Reviews attendance, **approves or rejects leave**, adds new joiners | HR laptop |
| Main PC | Keeps running. Makes the **daily backup** automatically | Office |

### C. Every month (the payroll cycle)

```
 Attendance and leave final ─► Create payrun ─► Compute payslips (engine)
        (HR Manager)            (Payroll Mgr)     with salary rules
                                                        │
 Employees see payslip ◄─ Mark payments ◄─ Approve ◄─ Validate and review
   and download PDF        (Payroll Mgr)    payrun     warnings/anomalies
```

1. HR makes sure attendance and leave for the month are correct.
2. The Payroll Manager creates the month's **payrun** and computes it. The
   engine applies the salary rules (basic, HRA, PF, ESI, PT, TDS and so on) to
   every employee.
3. They review the warnings and anomalies (for example, a missing bank account
   or an unusual change in pay), then validate and approve.
4. They record payments (bank transfer or cash).
5. Employees open **My Payslips** on their phone and download the PDF.
6. The Owner or Admin looks at the **reports** (salary cost by department and so on).

### D. Occasionally

| Situation | What happens |
|---|---|
| New employee joins | HR adds them, or they send a join request that the Admin approves with the User role |
| Employee forgets password | Admin clicks **Reset password**, gives a temporary password, and the employee sets a new one at next login |
| Main PC is being replaced | Admin downloads the latest backup, installs on the new PC, runs `--restore <zip>` in Host mode, and turns the old PC off or to Solo |
| Something went wrong with data | Restore yesterday's backup (the current data is kept in `before-restore-<time>`) |
| Year end / new year | Import the new year's holiday list; check statutory rates (PF, ESI, PT, TDS) are still correct |

---

## 4. Use case list (for the project report)

| # | Use case | Main actor | Mode |
|---|---|---|---|
| UC1 | Install and create organization | Admin | Solo/Host |
| UC2 | Share the app on Wi-Fi (address and QR code) | Admin | Host |
| UC3 | Request to join a room with a join code | New user | Host |
| UC4 | Approve or reject a join request and choose a role | Admin | Host |
| UC5 | Manage departments, designations, locations | Admin / HR | Both |
| UC6 | Add or edit employees and contracts | HR Manager | Both |
| UC7 | Define working schedules and holidays | HR Manager | Both |
| UC8 | Check in / check out | Employee | Host |
| UC9 | Apply for leave; approve or reject leave | Employee / HR | Host |
| UC10 | Recruitment and onboarding tasks | HR Manager | Both |
| UC11 | Define salary structures and formula rules | Payroll Manager | Both |
| UC12 | Create, compute, validate and approve a payrun | Payroll Manager | Both |
| UC13 | Record salary payments | Payroll Manager | Both |
| UC14 | View and download payslips | Employee | Host |
| UC15 | View reports and analytics | Admin / HR / Payroll | Both |
| UC16 | View audit log | Admin | Both |
| UC17 | Automatic daily backup; manual backup and download | System / Admin | Both |
| UC18 | Restore a backup / move to a new main PC | Admin | Both |
| UC19 | Reset a forgotten password | Admin / Employee | Both |

---

## 5. How we (the team) use it

| Purpose | How |
|---|---|
| **Develop** | Run the backend (`uvicorn app.main:app --reload`, port 8000) and the frontend (`npm run dev`, port 3000) |
| **Demo data** | `python -m app.seed`, or later `PeoplePay360.exe --demo` |
| **Test on the network** | `python -m app.launcher --mode host --demo`, then open the printed address on a phone using a **phone hotspot** (college Wi-Fi often blocks device-to-device traffic) |
| **Build the .exe** | `build_exe.bat`, which produces `dist\PeoplePay360\` (then optionally an Inno Setup installer) |
| **Check before each commit** | `pytest -q`, `alembic check`, `npm run lint`, `npx tsc --noEmit` |

### Viva demo script (about 10 minutes)

1. Start PeoplePay360.exe in **Host mode** on the laptop and show the address and QR code.
2. Connect a phone to the laptop's hotspot and **scan the QR**.
3. On the phone, **send a join request**. On the laptop, as Admin, **approve it**
   as User.
4. On the phone, **check in** and **apply for leave**. On the laptop, as HR,
   **approve the leave**. Both screens show the same data.
5. As Payroll Manager, **run the month's payroll**: compute, show a payslip
   breakdown (PF, ESI, PT, TDS), approve.
6. On the phone, open **My Payslips** and download the PDF.
7. Show **Backups** (daily automatic, "Backup now") and explain **restore**.
8. Explain **why one main database and no sync** (section 1).

---

## 6. Limitations and how to answer questions about them

| Question | Answer |
|---|---|
| What if the main PC is switched off? | Nobody can use the app until it is back on. Keep the main PC on in office hours (a UPS helps). This is the price of having no cloud. |
| Can employees use it from home? | Not by default: only on the office network. Future option: a private VPN such as Tailscale. The data still stays on the main PC; no cloud storage is used. |
| Is it secure on Wi-Fi? | Logins use passwords hashed with bcrypt and short-lived tokens, roles limit what each person sees, and every important action is audit-logged. **But the connection is plain HTTP**, so someone on the same Wi-Fi could read traffic. Use a private Wi-Fi with a strong password or a hotspot. Future work: HTTPS with a local certificate. |
| What if the hard disk fails? | Daily backups keep the last 30 days. Copy a backup to a USB drive or another PC regularly, because backups on the same disk don't survive a disk failure. |
| Can two offices use it? | Each office can run its own main PC, each with its own rooms. They are not merged (see "Why no sync"). |
| Are the tax and PF figures correct? | They follow the official figures for FY 2026-27, kept in one file with sources so they're easy to update, but they are for demonstration and must be verified before real payroll. |
| How is this different from cloud HR software? | No monthly fee, works without internet, and data never leaves the office. In exchange, the organization looks after one PC and its backups. |

---

## 7. What is built and what is left

| Part | Status |
|---|---|
| HR, attendance, leave, recruitment, onboarding, documents | ✅ Built |
| Salary rules engine, payruns, payslips, payments, reports | ✅ Built |
| Four role workspaces, audit log, notifications | ✅ Built |
| One server (backend serves the website) | ⬜ TODO step 1 |
| Launcher with Solo and Host modes, address and QR code | ⬜ TODO step 2 |
| Daily backups and restore | ⬜ TODO step 3 |
| Join a room with a code and Admin approval | ⬜ TODO step 4 |
| Windows .exe | ⬜ TODO step 5 |
| Forgot password, holidays, Indian statutory payroll | ⬜ TODO steps 6–8 |
| Auto-discovery, handing over the main PC | ⬜ Optional (steps 9–10) |

See [TODO.md](../TODO.md) for the checklist and [AI_PROMPTS.md](AI_PROMPTS.md)
for the prompts.
