
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include "fintrack.h"

Transaction transactions[MAX_TRANSACTIONS];
int transactionCount = 0;
int nextId = 1;
float monthlyBudget = 0.0f;

void pauseScreen(void) {
    printf("\nPress Enter to continue...");
    getchar();
}

int readInt(const char *prompt, int min, int max) {
    char input[100];
    int value;
    char extra;

    while (1) {
        printf("%s", prompt);

        if (!fgets(input, sizeof(input), stdin))
            continue;

        if (sscanf(input, "%d %c", &value, &extra) == 1 &&
            value >= min && value <= max)
            return value;

        printf("Invalid input. Try again.\n");
    }
}

float readAmount(const char *prompt) {
    char input[100];
    float amount;
    char extra;

    while (1) {
        printf("%s", prompt);

        if (!fgets(input, sizeof(input), stdin))
            continue;

        if (sscanf(input, "%f %c", &amount, &extra) == 1 &&
            amount > 0 && amount <= 100000000.0f)
            return amount;

        printf("Enter a valid positive amount.\n");
    }
}

void readText(const char *prompt, char *output, int size) {
    printf("%s", prompt);

    if (fgets(output, size, stdin)) {
        output[strcspn(output, "\n")] = '\0';
    } else {
        output[0] = '\0';
    }
}

int validDate(const char *date) {
    int year, month, day;
    char extra;

    if (sscanf(date, "%4d-%2d-%2d%c",
               &year, &month, &day, &extra) != 3)
        return 0;

    if (strlen(date) != 10 ||
        year < 2000 || year > 2100 ||
        month < 1 || month > 12 ||
        day < 1 || day > 31)
        return 0;

    int leap = (year % 400 == 0) ||
               (year % 4 == 0 && year % 100 != 0);

    int days[] = {0,31,28,31,30,31,30,31,31,30,31,30,31};

    if (leap)
        days[2] = 29;

    return day <= days[month];
}

void readDate(char *date) {
    while (1) {
        readText("Date (YYYY-MM-DD): ", date, 11);

        if (validDate(date))
            return;

        printf("Invalid date. Example: 2026-11-21\n");
    }
}

void addTransaction(int type) {
    if (transactionCount >= MAX_TRANSACTIONS) {
        printf("Transaction limit reached!\n");
        return;
    }

    Transaction *t = &transactions[transactionCount];

    t->id = nextId++;
    t->type = type;
    t->amount = readAmount("Enter amount (Rs.): ");

    readText("Enter category: ", t->category, TEXT_SIZE);
    readText("Enter description: ", t->description, TEXT_SIZE);
    readDate(t->date);

    if (strlen(t->category) == 0)
        strcpy(t->category, "General");

    transactionCount++;

    saveData();

    printf("\nTransaction added successfully!\n");
}

void viewTransactions(void) {
    if (transactionCount == 0) {
        printf("\nNo transactions available.\n");
        return;
    }

    printf("\n%-5s %-9s %-12s %-15s %-12s\n",
           "ID", "Type", "Amount", "Category", "Date");

    printf("--------------------------------------------------------------\n");

    for (int i = 0; i < transactionCount; i++) {
        Transaction t = transactions[i];

        printf("%-5d %-9s Rs.%-8.2f %-15.15s %-12s\n",
               t.id,
               t.type == 1 ? "Income" : "Expense",
               t.amount,
               t.category,
               t.date);

        printf("      Description: %s\n", t.description);
    }
}

int findTransaction(int id) {
    for (int i = 0; i < transactionCount; i++) {
        if (transactions[i].id == id)
            return i;
    }

    return -1;
}

void editTransaction(void) {
    viewTransactions();

    if (transactionCount == 0)
        return;

    int id = readInt("\nEnter transaction ID: ", 1, 100000000);
    int index = findTransaction(id);

    if (index == -1) {
        printf("Transaction not found.\n");
        return;
    }

    printf("\n1. Edit Amount\n");
    printf("2. Edit Category\n");
    printf("3. Edit Description\n");
    printf("4. Edit Date\n");

    int choice = readInt("Choose option: ", 1, 4);

    if (choice == 1)
        transactions[index].amount =
            readAmount("Enter new amount: ");

    else if (choice == 2)
        readText("Enter new category: ",
                 transactions[index].category, TEXT_SIZE);

    else if (choice == 3)
        readText("Enter new description: ",
                 transactions[index].description, TEXT_SIZE);

    else
        readDate(transactions[index].date);

    saveData();
    printf("Transaction updated successfully!\n");
}

void deleteTransaction(void) {
    viewTransactions();

    if (transactionCount == 0)
        return;

    int id = readInt("\nEnter transaction ID: ", 1, 100000000);
    int index = findTransaction(id);

    if (index == -1) {
        printf("Transaction not found.\n");
        return;
    }

    char confirm[10];
    readText("Type YES to confirm deletion: ", confirm, sizeof(confirm));

    if (strcmp(confirm, "YES") != 0) {
        printf("Deletion cancelled.\n");
        return;
    }

    for (int i = index; i < transactionCount - 1; i++)
        transactions[i] = transactions[i + 1];

    transactionCount--;

    saveData();
    printf("Transaction deleted successfully!\n");
}

void searchTransactions(void) {
    char keyword[TEXT_SIZE];
    int found = 0;

    readText("Search category or description: ",
             keyword, TEXT_SIZE);

    if (strlen(keyword) == 0) {
        printf("Search keyword cannot be empty.\n");
        return;
    }

    for (int i = 0; keyword[i]; i++)
        keyword[i] = (char)tolower((unsigned char)keyword[i]);

    printf("\nSearch Results:\n");

    for (int i = 0; i < transactionCount; i++) {
        char category[TEXT_SIZE];
        char description[TEXT_SIZE];

        strcpy(category, transactions[i].category);
        strcpy(description, transactions[i].description);

        for (int j = 0; category[j]; j++)
            category[j] = (char)tolower((unsigned char)category[j]);

        for (int j = 0; description[j]; j++)
            description[j] = (char)tolower((unsigned char)description[j]);

        if (strstr(category, keyword) ||
            strstr(description, keyword)) {

            printf("ID: %d | %s | Rs. %.2f | %s\n",
                   transactions[i].id,
                   transactions[i].type == 1 ? "Income" : "Expense",
                   transactions[i].amount,
                   transactions[i].category);

            found = 1;
        }
    }

    if (!found)
        printf("No matching transactions found.\n");
}
