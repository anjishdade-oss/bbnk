# CENTRAL RESERVE — Central Banking System Simulator

> **IMPORTANT IDENTITY & COMPLIANCE DISCLAIMER**
> **CENTRAL RESERVE — Central Banking System Simulator** is an independent educational and software engineering demonstration platform.
> - It is **NOT** the Federal Reserve System.
> - It does not claim affiliation, authorization, endorsement, or official status from the Federal Reserve System, any Federal Reserve Bank, the U.S. Department of the Treasury, or any government agency.
> - Every simulated institution, routing code (`CR-INST-XXXXXX`), reserve account (`CR-RSV-XXXXXXXXXX`), wire transfer (`CR-FW-YYYYMMDD-XXXXXX`), ACH batch (`CR-ACH-BATCH-XXXXXX`), statement, email notification, and PDF document visibly carries a **`DEMO / SIMULATED`** label and the mandatory watermark:
>   `CENTRAL RESERVE — SIMULATED DEMO DOCUMENT — NOT A REAL BANK ACCOUNT OR FINANCIAL INSTRUMENT`.

---

## 1. Architecture & Technology Stack

### Frontend (`/frontend`)
- **Framework:** React 18 + Vite 5
- **Styling:** Tailwind CSS (Institutional Deep Navy `#0A1628`, Slate, Muted Steel Blue `#2563EB`, Tabular Numerals)
- **State Management:** Redux Toolkit (`auth`, `ui`)
- **Routing:** React Router DOM v6 across 4 segregated portals
- **Charts & Visualization:** Recharts (6 Executive charts + Public Macroeconomic & Policy charts)
- **Icons:** Lucide React

### Backend (`/backend`)
- **Runtime & API:** Node.js + Express.js REST API (`/api/v1/*`)
- **Database & Services:** Firebase Admin SDK + Cloud Firestore (`firestore.rules`, `firestore.indexes.json`, `storage.rules`) with built-in automatic persistent local Firestore-compatible engine (`backend/data/firestore-local.json`) so the entire platform runs out-of-the-box locally even before cloud credentials are provided.
- **Accounting Engine:** Centralized Double-Entry Accounting Engine (`backend/src/services/accountingEngine.js`) operating strictly in **integer minor currency units (cents, `$1.00 = 100`)** with atomic Journal Headers, balanced Debit/Credit Ledger Legs, idempotency protection, compensating reversals, and full reconciliation.
- **Document & Email Engine:** PDFKit watermarked document generator (`backend/src/services/pdfGeneratorService.js`) and Nodemailer dynamic template engine (`backend/src/services/emailService.js`).

---

## 2. Application Portals (Admin & Customer User Model)

1. **Public Information Portal (`/`)** — 10 institutional pages:
   - Home (`/`), About Simulator (`/about`), Central Banking Overview (`/overview`), Monetary Policy (`/monetary-policy`), Payment Systems (`/payment-systems`), Economic Indicators (`/economic-indicators`), Financial Stability (`/financial-stability`), Research & Publications (`/research`), Contact & Support (`/contact`), and Demo Portal Login (`/login`).
2. **Customer Portal (`/customer/*`)** — Role: `CUSTOMER`:
   - Customer Overview Dashboard, Reserve Accounts & Immutable Double-Entry Ledger Explorer, Fedwire Funds RTGS & FedACH Batch Transfers, Discount Window Collateralized Borrowing & Repayment, Currency Vault Distribution & Unfit Return Orders, Supervision & Compliance Remediation, Watermarked PDF Statements & Authorized Representatives.
3. **Admin Portal (`/admin/*`)** — Role: `ADMIN`:
   - Real-Time Firestore-Aggregated Executive Dashboard (12 KPIs + 6 Recharts visualizations + live double-entry reconciliation verification), Institution Lifecycle Management, Reserve Account Provisioning & Double-Entry Accounting Operations, Fedwire & FedACH Administration & Reversals, Treasury General Account (TGA) Operations, Monetary Policy Configuration, Economic Indicators Management, Banking Supervision, Discount Window Underwriting, Currency Vault Fulfillment, Users & Permissions Management (`ADMIN` / `CUSTOMER` only), 9-Category Email Template Editor, 8-Type Watermarked PDF Document Generator, Reporting & Analytics Center (CSV/PDF export), Audit & Security Center, and 1-Click Deterministic Demo Data Reset.

---

## 3. Cloud Firestore Database Structure (35 Collections)

Defined and protected in [`firestore.rules`](file:///Users/nispal/Desktop/WORK/Bank/firestore.rules) and indexed in [`firestore.indexes.json`](file:///Users/nispal/Desktop/WORK/Bank/firestore.indexes.json):

`users`, `userProfiles`, `staffProfiles`, `institutions`, `institutionRepresentatives`, `reserveAccounts`, `accountApplications`, `transactions`, `ledgerEntries`, `journalEntries`, `paymentOrders`, `fedwireSimulations`, `achBatches`, `achEntries`, `settlementRecords`, `treasuryAccounts`, `treasuryTransactions`, `monetaryPolicy`, `policyHistory`, `economicIndicators`, `economicData`, `supervisionCases`, `examinations`, `riskAssessments`, `correctiveActions`, `discountWindowRequests`, `discountWindowLoans`, `currencyInventory`, `currencyRequests`, `notifications`, `emailTemplates`, `documents`, `supportTickets`, `auditLogs`, `securityEvents`, `systemSettings`, `bankConfiguration`.

---

## 4. Demo Account Credentials for Local Testing (Admin & Customer Only)

The login screen (`/login`) includes both standard Email/Password authentication and a **1-Click Demo Login Launcher**.

| User Type / Portal | Display Name (`Role`) | Assigned Entity | Email | Password |
|--------------------|-----------------------|-----------------|-------|----------|
| **Admin (`/admin`)** | Eleanor Vance (`ADMIN`) | CENTRAL RESERVE Administration | `admin@centralreserve.demo` | `CentralReserve#2026` |
| **Customer (`/customer`)** | Jonathan Mercer (`CUSTOMER`) | Meridian National Bancorp (Demo) | `customer@meridianbank.demo` | `DemoCustomer#2026` |
| **Customer (`/customer`)** | Evelyn Vance-Hart (`CUSTOMER`) | Atlantic Horizon Trust Bank (Demo) | `customer@atlantichorizon.demo` | `DemoCustomer#2026` |
| **Customer (`/customer`)** | Kenji Tanaka (`CUSTOMER`) | Pacific Crest Institutional Bank (Demo) | `customer@pacificcrest.demo` | `DemoCustomer#2026` |
| **Customer (`/customer`)** | Hannah Abbott (`CUSTOMER`) | Heartland Prairie Federal Credit Union (Demo) | `customer@heartlandcu.demo` | `DemoCustomer#2026` |

---

## 5. Setup, Seeding, Running & Testing Instructions

### Step 1 — Install Dependencies
```bash
npm run install:all
```

### Step 2 — Seed Deterministic Demo Data (15 Institutions, 20 Reserve Accounts, 105+ Balanced Transactions)
```bash
npm run seed
```

### Step 3 — Run Automated Double-Entry Accounting & API Test Suite
```bash
npm test
```

### Step 4 — Start Backend & Frontend Development Servers
```bash
# Terminal 1: Start Express + Firebase Admin Backend (Port 4001)
npm run dev:backend

# Terminal 2: Start React + Vite Frontend (Port 5173)
npm run dev:frontend
```
Open `http://localhost:5173` in your browser.

---

## 6. Firebase Cloud Setup & Deployment Instructions

1. Create a Firebase project in the Firebase Console and enable **Authentication (Email/Password)**, **Cloud Firestore**, **Cloud Storage**, and **App Check**.
2. Copy [`.env.example`](file:///Users/nispal/Desktop/WORK/Bank/.env.example) to `backend/.env` and populate `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` from your Firebase Service Account JSON (or set `FIRESTORE_EMULATOR_HOST=localhost:8080` to use the Firebase Emulator Suite).
3. Deploy Firestore Security Rules, Composite Indexes, Storage Rules, and Frontend Hosting:
```bash
npm run build
firebase deploy --only firestore:rules,firestore:indexes,storage,hosting
```
