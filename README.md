# KiraKira — Salary Budget, Commitments & Debt Tracker (PWA)

A mobile-first Progressive Web App for monthly salary budgeting, recurring commitments, debt tracking, DSR analysis, and cloud sync using **Google Sheets**.

**Live app:** https://mohdhakim717.github.io/kirakira/

## Features
- **Biometric & PIN Lock**: Lock screen on launch using **WebAuthn** (Fingerprint / Face ID) with a 4–6 digit PIN fallback (SHA-256 salted hash).
- **Monthly Budget & Commitments**: Record net salary and side income, plus commitments by category (`Fixed`, `Debt`, `Variable`, `Savings`), with **Copy Fixed Commitments to New Month**.
- **Insights & Analytics**: Summary cards with **Net Balance (Safe to Spend)**, Chart.js charts (category breakdown & 6-month trend), and automatic **Debt Service Ratio (DSR)** insights.
- **Reminders**: *Due Soon & Overdue (≤ 3 days)* section, Web Notifications API, and downloadable `.ics` calendar files.
- **Offline-First + Google Sheets DB**: Fast `localStorage` cache with a manual sync button and automatic sync when online.

## Files
- `index.html` — Full single-file app (HTML + CSS + JS).
- `manifest.json` — PWA install configuration.
- `sw.js` — Service Worker for offline support.
- `Code.gs` — Google Apps Script backend (`doGet` & `doPost`) for Google Sheets.

## Google Sheet Structure
| Tab | Row 1 Headers |
| --- | --- |
| `Incomes` | `MonthYear`, `NetSalary`, `SideIncome`, `Notes`, `UpdatedAt` |
| `Commitments` | `ID`, `MonthYear`, `ItemName`, `Category`, `Amount`, `DueDate`, `Status`, `Notes`, `UpdatedAt` |
| `DeletedLog` | `ID`, `DeletedAt` |

Tabs and headers are created automatically on first sync.

## Connecting Google Sheets
1. Create a new **Google Sheet** → **Extensions → Apps Script**.
2. Paste the full contents of `Code.gs` into the editor and click **Save**.
3. Click **Deploy → New deployment** → type **Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
4. Click **Deploy**, authorize access, and copy the Web App URL (`https://script.google.com/macros/s/.../exec`).
5. Open **KiraKira** → **Settings** tab → paste the URL and tap **Save URL & Sync to GSheet Now**.

*Optional:* add a Script Property `KIRAKIRA_SECRET` in Apps Script and enter the same value in KiraKira's API Secret field.
