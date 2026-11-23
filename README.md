:::writing{variant="document" id="62841"}
# 💰 FinTrack – Advanced Expense Manager

**FinTrack** is a console-based personal finance management application developed using the C programming language. It helps users manage income, expenses, monthly budgets, and financial reports with permanent local file storage.

## ✨ Features

- Add income and expense transactions
- View all transactions
- Edit and delete transactions
- Search transactions by category or description
- Track total income, expenses, balance, and savings rate
- Set monthly expense budgets
- Generate monthly financial reports
- Generate category-wise expense reports
- Automatically save and load data using file handling
- Input validation for amounts, dates, and menu choices

## 🛠️ Technologies Used

- Language: C
- Compiler: GCC
- IDE: Visual Studio Code
- Concepts: Structures, Functions, Arrays, Pointers, File Handling

## 📁 Project Structure

```text
FinTrack/
│
├── fintrack.c
├── fintrack.exe
├── fintrack.dat
├── budget.dat
└── README.md
```

## ⚙️ Installation and Setup

### Requirements

- Windows
- Visual Studio Code
- GCC Compiler

### Compile the project

```bash
gcc -std=c99 -Wall -Wextra fintrack.c -o fintrack.exe
```

### Run the application

```powershell
.\fintrack.exe
```

## 💾 Data Storage

FinTrack uses local binary files to store information:

- `fintrack.dat` – Stores transaction records.
- `budget.dat` – Stores monthly budget information.

These files are created automatically when data is saved.

**Note:** The application uses local, unencrypted storage. Do not use real sensitive financial information.

## 🎯 Project Objective

The objective of FinTrack is to demonstrate practical implementation of C programming concepts through a useful personal finance management application.

## 🚀 Future Improvements

- Graphical User Interface (GUI)
- User authentication
- Export reports to CSV
- Password-protected data
- Advanced financial analytics

## 👨‍💻 Developer

Developed as a C programming project to practice software development, data management, and file handling.
:::