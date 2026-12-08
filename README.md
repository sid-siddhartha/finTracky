# FinTracky – Personal Finance Tracker

**Take control of your money. Track every rupee. Understand your finances.**

FinTracky is a personal finance management application designed to help individuals track their income, expenses, balances, savings, debts, and financial commitments in one place.

It provides a comprehensive view of personal finances through dashboards, transaction tracking, account management, expense analytics, budgeting, and settlement management.

Built with a privacy-first, local-first approach, FinTracky stores financial information directly on the user's device rather than relying on a centralized backend or cloud database.

## 🌐 Live Application

**[Visit FinTracky](https://fintracky.netlify.app/)**

## ✨ Features

### 📊 Financial Dashboard
- View total balance across accounts.
- Monitor income, expenses, and net worth.
- Get an overview of financial activity.
- Track outstanding payables and receivables.

### 💰 Transaction Management
- Record income and expenses.
- Manage multiple financial accounts.
- Transfer money between accounts.
- Track opening balances and reconcile account balances.
- Categorize transactions and use tags.
- Manage recurring transactions.

### 🤝 Split Expenses & Settlements
- Track shared expenses.
- Record amounts owed to and by others.
- Manage settlements and outstanding balances.
- Keep track of financial commitments.

### 💳 Credit Card Management
- Track credit card transactions.
- Monitor outstanding balances.
- Manage card-related financial activity.

### 🎯 Budget & Financial Goals
- Create and manage budgets.
- Monitor spending against budget limits.
- Track savings goals and financial progress.

### 📈 Analytics & Reports
- Visualize income and expense trends.
- Analyze spending by category.
- Monitor net worth.
- Review financial activity through statistics and charts.

### 🧾 Receipts & Data Management
- Attach and manage transaction receipts.
- Import financial data from supported formats.
- Export financial information and reports.
- Create and restore encrypted backups.

### 🔐 Privacy & Security
- Local PIN-based application protection.
- AES-256-GCM encryption for protected financial data.
- PBKDF2-HMAC-SHA256 key derivation.
- Device-local data storage using IndexedDB.
- No mandatory account registration.
- No centralized backend or cloud database.

### 📱 Progressive Web App (PWA)
- Installable on supported devices.
- Service worker support.
- Offline access to locally available application functionality.
- Responsive desktop and mobile experience.

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| HTML5 | Application structure |
| CSS3 | Styling and responsive layouts |
| JavaScript | Application logic |
| IndexedDB | Local financial data storage |
| Web Crypto API | Cryptographic operations |
| Service Workers | Offline functionality |
| PWA | Installable web application |
| Netlify | Hosting and deployment |

## 🏗️ Architecture

FinTracky follows a local-first architecture.

- The frontend runs directly in the browser.
- IndexedDB stores application data locally.
- Web Crypto API provides cryptographic functionality.
- Service workers support offline application functionality.
- No application backend or cloud database is required.

**Data flow:**

Browser UI → JavaScript Application → IndexedDB

## 🔒 Data & Privacy

FinTracky is designed around device-local storage.

- Financial information is stored in the browser's IndexedDB.
- Application data is not automatically synchronized across devices.
- Clearing browser site data may result in loss of locally stored information.
- Users should maintain encrypted backups.
- Offline functionality depends on successful application caching.

Encryption and PIN protection are additional security measures, not a guarantee against every form of device or browser compromise.

## ⚠️ Disclaimer

FinTracky is a personal finance tracking tool intended for individual financial record-keeping.

It is not a banking application, financial institution, accounting service, or investment advisory platform.

Users are responsible for maintaining their financial backups and verifying imported financial information.

## 📌 Project Status

FinTracky is an independently developed personal finance project built with a focus on usability, privacy, and financial visibility.

The project is designed for individual use rather than multi-user financial management.

---

**FinTracky — Your money, your records, your control.**
