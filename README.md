# 💰 FinTrack – Smart Personal Finance Manager

**FinTrack** is a personal finance management application available as both a **Web Application** (backed by a C HTTP server and Supabase cloud authentication/database) and a **C Console Application**. It helps users track income, expenses, monthly budgets, savings goals, and financial reports.

🌐 **Live Demo:** https://bhaveshtak.github.io/FinTrack/

## ✨ Features

- **User Authentication:** Sign up, login, and logout powered by Supabase Auth with per-user data isolation
- **Interactive Dashboard:** Real-time overview of total income, total expenses, current balance, savings rate, monthly insights, and charts
- **Transaction Management:** Add, view, edit, and delete income and expense transactions
- **Search & Filters:** Filter transactions by keyword, type (Income/Expense), and category
- **Monthly Budget Tracking:** Set a monthly expense limit with live progress bar and warning alerts
- **Monthly Savings Goal:** Set a monthly savings target and track progress
- **Financial Reports:** Generate monthly income/expense summaries and category-wise expense breakdowns
- **CSV Export & Dark Mode:** Export transactions to `FinTrack_Transactions.csv` and toggle Dark/Light theme
- **C Console Version:** Standalone terminal application with local binary storage (`fintrack.dat`), backup/restore, and CSV export

## 🛠️ Technologies Used

| Technology | Purpose |
|---|---|
| C (GCC / MinGW) | Console Application & Local HTTP Web Server (`Winsock2`) |
| HTML5 | Web Frontend Structure |
| CSS3 | Responsive Styling & Dark/Light Mode |
| JavaScript | Frontend Logic, Charts & Filters |
| Supabase | User Authentication & Cloud PostgreSQL Database |
| GitHub Pages | Live Web Hosting via GitHub Actions |
| Git & GitHub | Version Control |

## 📁 Project Structure

```text
FinTrack/
├── main.c                        # Console app entry point & menu
├── transactions.c                # Transaction CRUD & search logic
├── reports.c                     # Dashboard, budget & report generation
├── storage.c                     # Binary storage, backup/restore & CSV export
├── fintrack.h                    # Shared data structures & declarations
├── FinTrack-Web/
│   ├── backend/
│   │   ├── server.c              # Dual-stack Windows HTTP server (port 8080)
│   │   ├── api.c                 # Local C REST API handlers
│   │   └── api.h                 # API header
│   └── frontend/
│       ├── index.html            # Web UI layout & modals
│       ├── style.css             # Responsive & dark mode stylesheet
│       ├── script.js             # Frontend logic & Supabase integration
│       └── supabase-config.js    # Supabase client setup
└── .github/workflows/pages.yml   # GitHub Pages deployment workflow
```

## 🚀 Quick Start (Use Live Website)

1. Open **https://bhaveshtak.github.io/FinTrack/**
2. Click **Sign Up** to create a new account (or **Login** if you already have one)
3. Verify your email if prompted, then log in to manage your transactions, budgets, and reports

## ⚙️ Local Installation and Setup

### Requirements

- Windows with GCC (`MinGW`)

### 1. Clone the Repository

```bash
git clone https://github.com/bhaveshtak/FinTrack.git
cd FinTrack
```

### 2. Run the Web Application Locally

Compile and start the C web server:

```bash
gcc -std=c99 -Wall -Wextra FinTrack-Web/backend/server.c FinTrack-Web/backend/api.c transactions.c reports.c storage.c -lws2_32 -o FinTrackWeb.exe
.\FinTrackWeb.exe
```

Then open your browser and visit:

`http://localhost:8080`

### 3. Run the C Console Application

Compile and run the terminal version:

```bash
gcc -std=c99 -Wall -Wextra main.c transactions.c reports.c storage.c -o FinTrack.exe
.\FinTrack.exe
```

## 👨‍💻 Developer

**Project:** FinTrack – Smart Personal Finance Manager

**Built With:** C, Winsock2, HTML5, CSS3, JavaScript, Supabase, and GitHub Pages

---

⭐ If you find this project useful, consider giving the repository a star!
