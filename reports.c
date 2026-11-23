
#include <stdio.h>
#include <string.h>
#include "fintrack.h"

void showDashboard(void) {
    float income = 0.0f;
    float expense = 0.0f;

    for (int i = 0; i < transactionCount; i++) {
        if (transactions[i].type == 1)
            income += transactions[i].amount;
        else
            expense += transactions[i].amount;
    }

    printf("\n==================================================\n");
    printf("                 FINTRACK DASHBOARD\n");
    printf("==================================================\n");
    printf("Total Income    : Rs. %.2f\n", income);
    printf("Total Expense   : Rs. %.2f\n", expense);
    printf("Current Balance : Rs. %.2f\n", income - expense);

    if (income > 0)
        printf("Savings Rate    : %.2f%%\n",
               ((income - expense) / income) * 100);
    else
        printf("Savings Rate    : N/A\n");

    printf("Monthly Budget  : Rs. %.2f\n", monthlyBudget);
    printf("==================================================\n");
}

void setBudget(void) {
    monthlyBudget = readAmount("Enter monthly expense budget: ");

    saveData();

    printf("Monthly budget saved successfully!\n");
}

void monthlyReport(void) {
    int month = readInt("Enter month (1-12): ", 1, 12);
    int year = readInt("Enter year (2000-2100): ", 2000, 2100);

    float income = 0.0f;
    float expense = 0.0f;

    for (int i = 0; i < transactionCount; i++) {
        int tMonth =
            (transactions[i].date[5] - '0') * 10 +
            (transactions[i].date[6] - '0');

        int tYear =
            (transactions[i].date[0] - '0') * 1000 +
            (transactions[i].date[1] - '0') * 100 +
            (transactions[i].date[2] - '0') * 10 +
            (transactions[i].date[3] - '0');

        if (tMonth == month && tYear == year) {
            if (transactions[i].type == 1)
                income += transactions[i].amount;
            else
                expense += transactions[i].amount;
        }
    }

    printf("\n========== MONTHLY FINANCIAL REPORT ==========\n");
    printf("Month/Year : %02d/%d\n", month, year);
    printf("Income     : Rs. %.2f\n", income);
    printf("Expense    : Rs. %.2f\n", expense);
    printf("Net Balance: Rs. %.2f\n", income - expense);
    printf("Monthly Budget: Rs. %.2f\n", monthlyBudget);

    if (monthlyBudget > 0) {
        printf("Budget Used: %.2f%%\n",
               expense / monthlyBudget * 100);
        printf("Remaining Budget: Rs. %.2f\n",
               monthlyBudget - expense);
    }

    printf("==============================================\n");
}

void categoryReport(void) {
    char categories[MAX_TRANSACTIONS][TEXT_SIZE];
    float totals[MAX_TRANSACTIONS] = {0};
    int count = 0;

    for (int i = 0; i < transactionCount; i++) {
        if (transactions[i].type != 2)
            continue;

        int found = -1;

        for (int j = 0; j < count; j++) {
            if (strcmp(categories[j],
                       transactions[i].category) == 0) {
                found = j;
                break;
            }
        }

        if (found == -1) {
            strcpy(categories[count], transactions[i].category);
            totals[count] = transactions[i].amount;
            count++;
        } else {
            totals[found] += transactions[i].amount;
        }
    }

    printf("\n========== CATEGORY-WISE EXPENSE REPORT ==========\n");

    if (count == 0) {
        printf("No expense records available.\n");
    } else {
        for (int i = 0; i < count; i++) {
            printf("%-20s Rs. %.2f\n",
                   categories[i], totals[i]);
        }
    }

    printf("==================================================\n");
}
