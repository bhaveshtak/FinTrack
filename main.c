
#include <stdio.h>
#include "fintrack.h"

void menu(void) {
    printf("\n");
    printf("====================================================\n");
    printf("                    FINTRACK                        \n");
    printf("          SMART PERSONAL FINANCE MANAGER            \n");
    printf("====================================================\n");

    printf("\nTRANSACTION MANAGEMENT\n");
    printf("----------------------------------------------\n");
    printf(" 1. Add Income\n");
    printf(" 2. Add Expense\n");
    printf(" 3. View All Transactions\n");
    printf(" 4. Search Transactions\n");
    printf(" 5. Edit Transaction\n");
    printf(" 6. Delete Transaction\n");

    printf("\nFINANCIAL ANALYSIS\n");
    printf("----------------------------------------------\n");
    printf(" 7. Dashboard\n");
    printf(" 8. Set Monthly Budget\n");
    printf(" 9. Monthly Financial Report\n");
    printf("10. Category-wise Expense Report\n");

    printf("\nDATA MANAGEMENT\n");
    printf("----------------------------------------------\n");
    printf("11. Export Transactions to CSV\n");
    printf("12. Backup Data\n");
    printf("13. Restore Data\n");

    printf("\nEXIT\n");
    printf("----------------------------------------------\n");
    printf("14. Exit Application\n");

    printf("====================================================\n");
}

int main(void) {

    int choice;

    // Load previously saved data
    loadData();

    printf("\n");
    printf("Welcome to FINTRACK!\n");
    printf("Your Personal Finance Manager\n");

    while (1) {

        menu();

        choice = readInt("Enter your choice: ", 1, 14);

        switch (choice) {

            case 1:
                addTransaction(1);
                break;

            case 2:
                addTransaction(2);
                break;

            case 3:
                viewTransactions();
                break;

            case 4:
                searchTransactions();
                break;

            case 5:
                editTransaction();
                break;

            case 6:
                deleteTransaction();
                break;

            case 7:
                showDashboard();
                break;

            case 8:
                setBudget();
                break;

            case 9:
                monthlyReport();
                break;

            case 10:
                categoryReport();
                break;

            case 11:
                exportCSV();
                break;

            case 12:
                backupData();
                break;

            case 13:
                restoreData();
                break;

            case 14:
                saveData();

                printf("\n");
                printf("====================================\n");
                printf(" Thank you for using FINTRACK!\n");
                printf(" Your data has been saved.\n");
                printf("====================================\n");

                return 0;

            default:
                printf("\nInvalid choice! Try again.\n");
        }

        pauseScreen();
    }

    return 0;
}
