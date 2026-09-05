# PeoplePay360: Comprehensive Evaluation & Project Defense Guide

> **Target Audience:** Project Evaluators, University/Industry Examiners, Technical Interviewers  
> **Prepared For:** Student / Developer Presentation & Viva Defense  
> **Project Name:** PeoplePay360  
> **Core Concept:** Offline-First Enterprise Human Resource (HR) & Deterministic Payroll ERP System  

---

## 1. Executive Summary & The "30-Second Elevator Pitch"

### What is PeoplePay360?
**PeoplePay360** is a full-stack, enterprise-grade Human Resource Management (HRMS) and Payroll ERP (Enterprise Resource Planning) platform designed to eliminate payroll calculation errors, statutory non-compliance, and operational delays.

Unlike conventional payroll systems that rely on hardcoded salary figures, manual spreadsheet calculations, or insecure scripting, PeoplePay360 implements a **deterministic, configuration-driven computation engine** powered by **Safe Abstract Syntax Tree (AST) formula evaluation**. Every rupee calculated is explainable, traceable, and backed by an immutable snapshot that preserves historical payroll integrity even if salary rules change in the future.

### Key Highlights to Tell the Evaluator:
1. **End-to-End Lifecycle:** Covers the complete HR workflow:  
   $$\text{Employee} \longrightarrow \text{Contract} \longrightarrow \text{Working Schedule} \longrightarrow \text{Attendance / Time-Off} \longrightarrow \text{Salary Structure} \longrightarrow \text{Salary Rules} \longrightarrow \text{Payrun Wizard} \longrightarrow \text{Payslip} \longrightarrow \text{Payment Disbursement}$$
2. **Zero Insecure `eval()` Calls:** Salary formulas written by HR (e.g., `0.5 * BASIC`, `min(GROSS * 0.12, 1800)`) are evaluated using Python's `ast.NodeVisitor` with an arithmetic whitelist, rendering arbitrary code injection impossible.
3. **Immutable Snapshotting:** Finalized payslips preserve the exact rules, formulas, and contract context at the time of execution. Future policy revisions never tamper with past financial records.
4. **Built-in Anomaly Detection & Sandbox Simulation:** Flags net pay swings, attendance gaps, or zero-deduction anomalies before disbursement, and allows HR to run non-destructive "what-if" payroll simulations.
5. **Modern Enterprise Architecture:** Decoupled modern frontend (Next.js 16, React 19, Tailwind CSS v4, TypeScript) paired with a high-performance backend (FastAPI, SQLAlchemy 2.0, Pydantic v2, Alembic, SQLite/PostgreSQL dual-engine).

---

## 2. Complete Technology Stack & Architecture

```mermaid
graph TD
    subgraph Frontend["Frontend Client (Next.js 16 + React 19)"]
        UI[Tailwind CSS v4 + Radix Primitives + Lucide Icons]
        Router[App Router: Dashboard, Employees, Payruns, Rules, etc.]
        State[AuthContext + LocalStorage State + Sonner Toasts]
        Charts[Recharts: Payroll Distribution & Financial Trends]
    end

    subgraph BackendAPI["Backend Services (FastAPI + Python 3.11+)"]
        AuthRouter["Auth Router (JWT, Bcrypt, Session)"]
        EmpRouter["Employees Router (CRUD + 360° Overview)"]
        PayrunRouter["Payrun Wizard Router (5-Stage Processing)"]
        PayrollRouter["Payroll Router (Explainability, Simulation, Anomalies)"]
        Middlewares["CORS + Global Exception Handler (Envelope Response)"]
    end

    subgraph CoreEngines["Deterministic Core Engines"]
        ASTEngine["AST Safe Formula Evaluator (formula.py)"]
        CalcEngine["Payroll Execution Engine (payroll.py)"]
        AnomalyEngine["Payroll Anomaly Detection Service"]
        AuditEngine["Tamper-Evident Audit Logging Service"]
    end

    subgraph DatabaseLayer["Data Persistence"]
        ORM[SQLAlchemy 2.0 + Alembic Migrations]
        DB[(SQLite / PostgreSQL Dual Engine)]
    end

    UI --> Router
    Router --> State
    State --> Charts
    Frontend -.->|REST HTTP / JSON| Middlewares
    Middlewares --> AuthRouter & EmpRouter & PayrunRouter & PayrollRouter
    PayrunRouter & PayrollRouter --> ASTEngine & CalcEngine & AnomalyEngine
    AuthRouter & EmpRouter & PayrunRouter --> AuditEngine
    CoreEngines --> ORM
    ORM --> DB
```

### Technology Breakdown Table

| Tier | Technology | Purpose & Justification |
| :--- | :--- | :--- |
| **Frontend Framework** | **Next.js 16.3.4 (React 19.2.8)** | Latest App Router architecture for optimal component streaming, typed layouts, and modular client-side rendering. |
| **Frontend Language** | **TypeScript 5** | Strict compile-time type safety preventing runtime null pointer and schema mismatch bugs. |
| **Styling & Design System** | **Tailwind CSS v4 + PostCSS** | Modern utility-first CSS design token system with responsive ergonomics and clean dark/light surface tokens. |
| **UI Components** | **Radix UI / Base UI + shadcn pattern** | Accessible, unstyled UI primitives wrapped into custom ERP components (PageShell, DataTable, KpiCard, StatusBadge). |
| **Data Visualization** | **Recharts 3.10** | SVG-rendered, interactive payroll distribution bars, historical trend lines, and departmental headcount charts. |
| **Form Management** | **React Hook Form + Zod** | High-performance, un-re-rendered form state paired with strict declarative schema validation. |
| **Backend Framework** | **FastAPI 0.115.6** | High-throughput asynchronous Python web framework with native OpenAPI/Swagger self-documentation. |
| **Data Validation** | **Pydantic v2.10.4** | High-speed Rust-core serialization and validation for all API request bodies and JSON responses. |
| **ORM & Database** | **SQLAlchemy 2.0 + Alembic** | Modern Python ORM using typed `Mapped[]` declarations, relationship lazy/eager loading, and declarative database migrations. |
| **Database Engines** | **SQLite (Dev) / PostgreSQL (Prod)** | Zero-configuration local database (`peoplepay360.db`) with full production portability to PostgreSQL via `psycopg2`. |
| **Security & Auth** | **python-jose (JWT) + Passlib (Bcrypt)** | Stateless HMAC-SHA256 bearer tokens, cryptographically salted password hashing, and granular RBAC checks. |
| **PDF Generation** | **ReportLab 4.2.5** | Programmatic vector PDF compilation for official payslip generation and employee distribution. |

---

## 3. Frontend Architecture Deep Dive

The frontend source code is located under `src/` and follows standard Next.js App Router best practices.

### 3.1 Routing Structure (`src/app/`)
- **Root Page (`src/app/page.tsx`):** Redirects unauthenticated users to `/login` and authenticated users to `/dashboard`.
- **Auth Group (`src/app/(auth)/login`):** Standalone login page featuring one-click persona switching (Admin, HR Manager, HR Payroll User, HR Payroll Manager) to facilitate rapid evaluation demos.
- **Dashboard Group (`src/app/(dashboard)/*`):** Wrapped in `layout.tsx` providing the persistent layout shell:
  - **`Sidebar` (`src/components/layout/Sidebar.tsx`):** Grouped navigation (Workforce, Payroll, Reports, Administration) with active state highlighting and permission-filtered nav items.
  - **`Header` (`src/components/layout/Header.tsx`):** Global breadcrumbs, quick search trigger (`Ctrl+K`), live persona indicator, and notification alerts.
  - **`CommandPalette` (`src/components/layout/CommandPalette.tsx`):** Global keyboard shortcut modal allowing instant navigation to any module, employee record, or payrun.

### 3.2 The 12 Enterprise Views (`src/components/views/`)

1. **`DashboardView.tsx` (`/dashboard`):**  
   - Executive Workforce KPIs: Total Employees (128), Present Today (116 / 90.6%), On Leave (7), Net Monthly Payroll (₹72.5L).
   - **Interactive Payroll Cycle Pipeline:** Visual 5-stage stepper (Draft $\rightarrow$ Attendance $\rightarrow$ Computation $\rightarrow$ Validation $\rightarrow$ Disbursed) linking directly to corresponding actions.
   - **Financial Trends Chart:** Interactive Recharts line and bar chart tracking Gross, Net, and Deductions across trailing months.
   - **Pending Authorizations Queue:** Actionable cards for approving leave requests, contract renewals, and arrear payouts.

2. **`EmployeesView.tsx` (`/employees`):**  
   - Paginated, searchable employee directory with multi-field filters (Department, Status).
   - Slide-out **Add Employee Drawer (`Sheet`)** with Zod schema validation for work email, CTC, joining date, and working schedule.
   - Click-to-inspect 360° overview modal displaying statutory IDs (PAN, UAN, PF number), bank details (IFSC, Account), and attendance rates.

3. **`ContractsView.tsx` (`/contracts`):**  
   - Tracks employment contracts across stages: Draft, Active, Expired.
   - Links every contract to a specific Base Wage, Salary Structure, and Working Schedule.
   - Prevents payroll execution for employees without an active, signed contract.

4. **`WorkingSchedulesView.tsx` (`/working-schedules`):**  
   - Manages shift types: Fixed (e.g., 9:30 AM – 6:30 PM, 5 days), Flexible, Shift-Based, and Remote.
   - Calculates weekly working hours and enforces lunch break deductions.

5. **`AttendanceView.tsx` (`/attendance`):**  
   - Daily punch logs, check-in/check-out timestamps, overtime hours, and attendance ratios.
   - Directly feeds into the calculation engine for unpaid leave deductions (Loss of Pay / LOP).

6. **`TimeOffView.tsx` (`/time-off`):**  
   - Allocation balances (Paid Leave, Casual Leave, Sick Leave, Unpaid Leave).
   - Approval workflow for pending time-off requests.

7. **`PayrunsView.tsx` (`/payruns`):**  
   - Multi-step batch execution console:
     - Step 1: Employee eligibility screening.
     - Step 2: Attendance & leave cutoff lock.
     - Step 3: Deterministic salary rule computation.
     - Step 4: Anomaly validation checks.
     - Step 5: Management approval and payment authorization.
   - Summary KPIs: Total Gross, Total Deductions, Net Payable.

8. **`PayslipsView.tsx` (`/payslips`):**  
   - List of generated payslips searchable by employee code or name.
   - Detailed payslip breakdown modal displaying Earnings, Statutory Deductions, Employer Contributions, and Net Pay.
   - "Explain Calculation" drawer and PDF download action.

9. **`SalaryStructuresView.tsx` (`/salary-structures`):**  
   - Reusable salary templates (e.g., *Executive Corporate Structure*, *Engineering Full-Time*, *Operations Shift*).
   - Displays sequence of active earnings and deduction rules assigned to each structure.

10. **`SalaryRulesView.tsx` (`/salary-rules`):**  
    - Configurable catalog of salary components:
      - **Earnings:** Basic Wage, House Rent Allowance (HRA), Special Allowance, Transport Allowance, Overtime Pay.
      - **Deductions:** Provident Fund (PF - Employee Share), Professional Tax (PT), Tax Deducted at Source (TDS), Loss of Pay (LOP).
    - Displays computation paradigm (`Percentage`, `Fixed Amount`, `Formula`, `Slab Table`).

11. **`PaymentsView.tsx` (`/payments`):**  
    - Payment disbursement status tracker (Pending, Processing, Completed, Failed).
    - Disbursement modes: Bank Transfer (NEFT, RTGS, IMPS) with bank payment file export options.

12. **`ReportsView.tsx` & `SettingsView.tsx` (`/reports`, `/settings`):**  
    - Statutory compliance summaries (PF ECR reports, TDS Form 24Q, PT returns).
    - Role management and system audit trail inspection.

### 3.3 State Management, Demo Mode & Local Storage
- **Resilient Offline/Demo Support:** Uses `useLocalStorage` hook (`src/hooks/useLocalStorage.ts`) and mock seed data (`src/data/mock-data.ts`) to ensure that all UI workflows—such as advancing a payrun, adding an employee, approving leaves, and switching roles—work instantly in frontend presentation mode without crashing if the backend service is offline.
- **Client-Side Role-Based Access Control (`src/lib/permissions.ts`):**  
  Uses a granular capability model (`can("payrun:approve")`, `can("salary:edit")`, etc.). Changing the active persona dynamically toggles edit buttons, approval actions, and restricted tabs.

---

## 4. Backend Architecture Deep Dive

The backend is built in Python with **FastAPI** under `backend/app/`.

### 4.1 Request-Response Pipeline
Every API request traverses a standardized pipeline:
1. **CORS Middleware:** Validates origins (`http://localhost:3000`).
2. **Dependency Injection (`app/core/dependencies.py`):**  
   - `DbSession`: Provides an isolated SQLAlchemy session per request, auto-closing on completion.
   - `CurrentUser`: Extracts and verifies the JWT Bearer token from the `Authorization` header and fetches the active user.
   - `require_permission(P.XYZ)`: Verifies if the authenticated user has the necessary permission code, throwing HTTP 403 otherwise.
3. **Pydantic Validation:** Input JSON is validated against strict Pydantic schemas (`app/schemas/`). Invalid payloads return HTTP 422 with exact field-level errors.
4. **Service Execution:** Business logic is isolated from HTTP handlers inside dedicated domain services (`app/services/`).
5. **Unified Envelope Response:** All responses leave wrapped in a standard JSON envelope:
   ```json
   {
     "data": { ... },
     "message": "Operation successful.",
     "timestamp": "2026-09-05T12:00:00Z"
   }
   ```
6. **Unified Error Handling:** Custom `AppException` instances map cleanly to semantic HTTP status codes (`401 AuthenticationError`, `403 AuthorizationError`, `404 NotFoundError`, `409 ConflictError`, `422 ValidationError`).

### 4.2 Database Models & Schema Design (`app/models/`)
The database schema consists of **14 tables** defined via SQLAlchemy 2.0:

```
[User] <--- (user_roles) ---> [Role] <--- (role_permissions) ---> [Permission]
   |
   +---> [AuditLog] (Records action, user_id, old_values, new_values, IP)
   |
   v
[Employee]
   |
   +---> [Contract] (links wage, start/end dates, working_schedule_id, salary_structure_id)
   +---> [WorkingSchedule] ---> [WorkingScheduleDay] (Mon-Fri hours, breaks)
   +---> [Attendance] (check_in, check_out, total_hours, overtime)
   +---> [TimeOffRequest] & [TimeOffAllocation] (leave tracking)
   |
   v
[Payrun] (batch: period_start, period_end, status: DRAFT -> COMPUTED -> APPROVED -> PAID)
   |
   +---> [Payslip] (immutable snapshot JSON, gross, deductions, net)
            |
            +---> [PayslipLine] (computed lines: code, base, rate, amount)
            +---> [Payment] (status, bank reference, disbursed_at)
```

---

## 5. The Heart of the Project: The Deterministic Payroll Engine

*Evaluators will likely ask: "How does salary calculation actually work? Show me the algorithm."*

### 5.1 The AST Safe Formula Evaluator (`app/engines/formula.py`)
Why not use `eval()`? In Python, running `eval("os.system('rm -rf /')")` allows arbitrary system compromise. If HR enters a formula like `__import__('os').system(...)`, an insecure system is hacked.

**PeoplePay360 Solution:**  
The formula engine uses Python's built-in `ast` (Abstract Syntax Tree) module. It parses the formula string into an AST tree and walks each node using a strict **allowlist**:
- **Allowed Nodes:** `ast.BinOp` (Add, Sub, Mult, Div, FloorDiv, Mod, Pow), `ast.UnaryOp`, `ast.Compare` (`==`, `!=`, `<`, `<=`, `>`, `>=`), `ast.IfExp` (ternary conditions), `ast.Constant` (numbers), `ast.Name` (variables), and `ast.Call` (whitelisted math functions: `min`, `max`, `abs`, `round`).
- **Forbidden Nodes:** Imports, attribute access (`.`), function definitions, lambdas, comprehensions, and subscript access are rejected *before* any math runs.
- **Division-by-Zero Protection:** Catches zero division gracefully and returns zero or raises a semantic `FormulaEvaluationError`.

### 5.2 The Calculation Context (`app/engines/context.py`)
Before calculating salary, the system creates a `CalculationContext` containing:
- `wage`: Base monthly wage from the active contract.
- `annual_ctc`: Total Cost to Company.
- `working_days`: Standard expected working days in the month.
- `present_days`: Verified attendance days.
- `unpaid_leave_days`: Approved unpaid leaves.
- `overtime_hours`: Accumulated overtime hours.
- `computed`: A dictionary storing the outputs of previous rules in the sequence!

### 5.3 Sequence Execution & Rule Cascading (`app/engines/payroll.py`)
Salary rules are sorted and executed strictly by their integer `sequence` field:

$$\text{Sequence 10: BASIC} = 0.50 \times \text{WAGE}$$
$$\text{Sequence 20: HRA} = 0.50 \times \text{BASIC}$$
$$\text{Sequence 30: SPECIAL\_ALLOWANCE} = \text{WAGE} - (\text{BASIC} + \text{HRA})$$
$$\text{Sequence 40: GROSS} = \text{BASIC} + \text{HRA} + \text{SPECIAL\_ALLOWANCE}$$
$$\text{Sequence 50: PF\_DEDUCTION} = \min(0.12 \times \text{BASIC}, 1800)$$
$$\text{Sequence 60: PROFESSIONAL\_TAX} = 200$$
$$\text{Sequence 70: TDS} = \text{Formula based on income tax slab}$$
$$\text{Sequence 90: NET\_PAY} = \text{GROSS} - \text{TOTAL\_DEDUCTIONS}$$

Because `computed` carries earlier results forward, any rule in the sequence can safely reference earlier rule codes (e.g., `HRA` referencing `BASIC`, or `PF` referencing `BASIC`).

### 5.4 Immutable Snapshots (`payslip.snapshot()`)
When a payrun is computed, the resulting lines, calculated amounts, and plain-language explanations are serialized into a JSON snapshot stored directly on the `Payslip` row.  
**Why this matters:** If HR edits the PF percentage or HRA formula in December, running a report on August payslips will *never* change August numbers. It guarantees legal and financial auditability.

---

## 6. Advanced Features: Explainability, Simulation & Anomalies

### 6.1 Explainable Payroll (`GET /api/v1/payroll/payslips/{id}/calculation`)
Every payslip line stores a human-readable `explanation` string generated by the engine.  
*Example:*  
- `HRA`: *"Computed as 50.00% of BASIC (₹50,000.00) = ₹25,000.00"*  
- `PF`: *"Computed via formula 'min(BASIC * 0.12, 1800)' with BASIC=50000 -> evaluated to ₹1,800.00"*  
This answers the question: *"Why did employee X receive this exact net salary?"* without requiring human recalculation.

### 6.2 "What-If" Payroll Simulation (`POST /api/v1/payroll/simulate`)
Enables HR to run a hypothetical scenario:
- *"What if we increase this employee's CTC by 15%?"*
- *"What if we switch their department to a different Salary Structure?"*  
The simulator runs the full payroll engine in a sandboxed session with forced database rollback (`db.rollback()`), returning baseline vs. simulated figures side-by-side without creating dirty records in the database.

### 6.3 Rule-Based Anomaly Detection (`GET /api/v1/payroll/anomalies`)
Before approving a payrun, the `PayrollAnomalyService` scans all draft payslips against statistical and logical boundaries:
1. **Net Salary Swing:** Flags any employee whose net pay has deviated by more than $\pm 20\%$ compared to their 3-month trailing average.
2. **Excessive Overtime:** Flags employees with overtime exceeding statutory thresholds.
3. **Attendance Discrepancies:** Detects missing check-in/check-out punches or unexcused absences.
4. **Zero Deductions:** Flags high gross salaries that have zero statutory tax or PF deductions.

---

## 7. Anticipated Evaluator Questions & High-Scoring Answers (Viva Defense)

### Q1: "Why did you build this as a separate Frontend and Backend instead of a monolithic app?"
> **Answer:**  
> "A decoupled architecture ensures separation of concerns, scalability, and security. The Next.js frontend delivers a fast, responsive user experience with client-side routing and optimistic UI updates. Meanwhile, the Python FastAPI backend acts as an independent computation and business logic service. In enterprise ERPs, payroll computation is CPU-intensive and requires mathematical precision with libraries like Python's `decimal` and `ast`. Keeping the backend decoupled allows us to scale payroll workers independently and serve both web clients and future mobile apps or third-party HR integrations via standard REST APIs."

### Q2: "How do you ensure floating-point precision errors do not occur in financial calculations?"
> **Answer:**  
> "In JavaScript and standard Python floats, binary floating-point representation causes rounding errors (like `0.1 + 0.2 = 0.30000000000000004`). In PeoplePay360, every financial calculation on the backend uses Python's standard `Decimal` class with `ROUND_HALF_UP` rounding quantized to two decimal places (`Decimal('0.01')`). In the database, all currency columns use `Numeric(12, 2)`, guaranteeing exact, cent-accurate financial accounting."

### Q3: "How is security implemented? Can any user approve a payrun?"
> **Answer:**  
> "Security is implemented at two levels:
> 1. **Authentication & Transport:** Stateless JWT tokens signed with HMAC-SHA256, user passwords hashed using `bcrypt` with automatic salting, and sanitized error messages to prevent username enumeration.
> 2. **Granular RBAC Authorization:** We use a capability-based permission model. Actions like running a payrun (`payrun:run`) and approving a payrun (`payrun:approve`) require distinct permissions. For example, an *HR Payroll User* can draft and compute a payrun, but only an *HR Payroll Manager* or *Admin* possesses the `payrun:approve` permission required to finalize it, preventing single-user fraudulent disbursements."

### Q4: "What happens if an employee leaves or joins in the middle of a pay period?"
> **Answer:**  
> "During Step 1 of the Payrun Wizard, the `EligibilityService` screens every employee. If an employee joined mid-month (e.g., September 15th for a September 1–30 period), the system checks contract start and end dates against the period. The `CalculationContext` prorates the standard expected working days, calculating salary based strictly on active tenure and attendance days rather than awarding the entire month's wage."

### Q5: "Can you explain how you prevent SQL Injection and Cross-Site Scripting (XSS)?"
> **Answer:**  
> - **SQL Injection:** We use SQLAlchemy 2.0 ORM with parameterized queries across all database operations. User inputs are never concatenated into raw SQL strings.
> - **XSS:** Next.js and React natively escape content rendered in JSX. Furthermore, all user input is sanitized and validated against strict Pydantic schemas on the backend and Zod schemas on the frontend before being processed."

### Q6: "How do you handle database migrations when models change?"
> **Answer:**  
> "We use **Alembic**, SQLAlchemy's official migration tool. Any changes made to our declarative models in `app/models/` are autogenerated into versioned migration scripts under `backend/alembic/versions/`. This allows deterministic upgrading and downgrading of database schemas across environments without data loss."

---

## 8. Live Demonstration Script (Step-by-Step for the Presentation)

When presenting to your evaluators, follow this exact 5-minute walkthrough:

```
Step 1: The Login & Persona Showcase
   ↳ Open /login.
   ↳ Highlight the 4 demo accounts (Admin, HR Manager, HR Payroll User, HR Payroll Manager).
   ↳ Explain how permissions dynamically control what each user can see and execute.

Step 2: The Executive Dashboard
   ↳ Navigate to /dashboard.
   ↳ Show the workforce KPIs (Total Employees, Attendance Rate, Net Payroll).
   ↳ Point out the Financial Trends chart (Recharts) showing month-on-month payroll expenditure.
   ↳ Show the "Payroll Cycle" pipeline stepper demonstrating the workflow.

Step 3: Employee 360 & Contract Association
   ↳ Navigate to /employees.
   ↳ Search for an employee (e.g., "Aarav Sharma").
   ↳ Click "Add Employee" to display the drawer; explain Zod validation and contract linkage.
   ↳ Explain that an employee cannot be paid without an active contract and working schedule.

Step 4: Salary Rules & Safe AST Engine
   ↳ Navigate to /salary-rules.
   ↳ Show how rules like BASIC, HRA, PF, and TDS are defined.
   ↳ Explain the AST formula evaluator and why it's safer than Python eval().

Step 5: The Payrun Wizard & Approval Flow
   ↳ Navigate to /payruns.
   ↳ Walk through the batch stepper: Draft -> Attendance Check -> Calculation -> Validation -> Approval.
   ↳ Click "Run Next Step" to demonstrate state progression and status badge updates.
   ↳ Open /payslips to show the resulting detailed payslip with earnings, deductions, and net pay.
```

---

## 9. Quick Reference File Map

| Purpose | Relevant Files |
| :--- | :--- |
| **Frontend Layout & Navigation** | [Header.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/layout/Header.tsx), [Sidebar.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/layout/Sidebar.tsx), [CommandPalette.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/layout/CommandPalette.tsx) |
| **Frontend Views** | [DashboardView.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/views/DashboardView.tsx), [EmployeesView.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/views/EmployeesView.tsx), [PayrunsView.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/views/PayrunsView.tsx), [SalaryRulesView.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/views/SalaryRulesView.tsx), [PayslipsView.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/components/views/PayslipsView.tsx) |
| **Frontend Context & Types** | [AuthContext.tsx](file:///c:/Users/patel/Desktop/people%20pay%20360/src/context/AuthContext.tsx), [permissions.ts](file:///c:/Users/patel/Desktop/people%20pay%20360/src/lib/permissions.ts), [index.ts](file:///c:/Users/patel/Desktop/people%20pay%20360/src/types/index.ts), [mock-data.ts](file:///c:/Users/patel/Desktop/people%20pay%20360/src/data/mock-data.ts) |
| **Backend Core & Config** | [main.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/main.py), [config.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/core/config.py), [database.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/core/database.py), [dependencies.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/core/dependencies.py) |
| **Backend Models (ORM)** | [hr.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/models/hr.py), [payroll.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/models/payroll.py), [auth.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/models/auth.py) |
| **Calculation Engines** | [formula.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/engines/formula.py), [payroll.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/engines/payroll.py), [context.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/engines/context.py) |
| **Backend Services** | [employee_service.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/services/employee_service.py), [payrun_service.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/services/payrun_service.py), [anomaly_service.py](file:///c:/Users/patel/Desktop/people%20pay%20360/backend/app/services/anomaly_service.py) |
