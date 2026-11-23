
#include <stdio.h>
#include "fintrack.h"

#define DATA_FILE "fintrack.dat"

void saveData(void) {
    FILE *fp = fopen(DATA_FILE, "wb");

    if (fp == NULL) {
        printf("Error: Unable to save data.\n");
        return;
    }

    fwrite(&transactionCount, sizeof(int), 1, fp);
    fwrite(&nextId, sizeof(int), 1, fp);
    fwrite(&monthlyBudget, sizeof(float), 1, fp);

    fwrite(transactions, sizeof(Transaction),
           transactionCount, fp);

    fclose(fp);
}

void loadData(void) {
    FILE *fp = fopen(DATA_FILE, "rb");

    if (fp == NULL)
        return;

    int count = 0;
    int id = 1;
    float budget = 0.0f;

    if (fread(&count, sizeof(int), 1, fp) != 1 ||
        fread(&id, sizeof(int), 1, fp) != 1 ||
        fread(&budget, sizeof(float), 1, fp) != 1 ||
        count < 0 || count > MAX_TRANSACTIONS ||
        id < 1 || budget < 0) {

        printf("Warning: Invalid or damaged data file.\n");
        fclose(fp);
        return;
    }

    if (fread(transactions, sizeof(Transaction),
              (size_t)count, fp) != (size_t)count) {

        printf("Warning: Incomplete transaction data.\n");
        fclose(fp);
        return;
    }

    transactionCount = count;
    nextId = id;
    monthlyBudget = budget;

    fclose(fp);

    printf("Saved data loaded successfully.\n");
}

static void writeCSVField(FILE *fp, const char *text) {
    fputc('"', fp);

    while (*text) {
        if (*text == '"')
            fputc('"', fp);

        fputc(*text, fp);
        text++;
    }

    fputc('"', fp);
}

void exportCSV(void) {
    FILE *fp = fopen("FinTrack_Transactions.csv", "w");

    if (fp == NULL) {
        printf("Error: Unable to create CSV file.\n");
        return;
    }

    fprintf(fp, "ID,Type,Amount,Category,Description,Date\n");

    for (int i = 0; i < transactionCount; i++) {
        Transaction t = transactions[i];

        fprintf(fp, "%d,%s,%.2f,",
                t.id,
                t.type == 1 ? "Income" : "Expense",
                t.amount);

        writeCSVField(fp, t.category);
        fputc(',', fp);

        writeCSVField(fp, t.description);
        fprintf(fp, ",%s\n", t.date);
    }

    fclose(fp);

    printf("\nCSV file exported successfully!\n");
    printf("File Name: FinTrack_Transactions.csv\n");
}

void backupData(void) {
    FILE *fp = fopen("FinTrack_Backup.dat", "wb");

    if (fp == NULL) {
        printf("\nError: Unable to create backup file.\n");
        return;
    }

    fwrite(&transactionCount, sizeof(int), 1, fp);
    fwrite(&nextId, sizeof(int), 1, fp);
    fwrite(&monthlyBudget, sizeof(float), 1, fp);
    fwrite(transactions, sizeof(Transaction), transactionCount, fp);

    fclose(fp);

    printf("\nBackup created successfully!\n");
    printf("File: FinTrack_Backup.dat\n");
}

void restoreData(void) {
    FILE *fp = fopen("FinTrack_Backup.dat", "rb");

    if (fp == NULL) {
        printf("\nNo backup file found!\n");
        return;
    }

    int count = 0;
    int id = 1;
    float budget = 0.0f;
    Transaction backupTransactions[MAX_TRANSACTIONS];

    if (fread(&count, sizeof(int), 1, fp) != 1 ||
        fread(&id, sizeof(int), 1, fp) != 1 ||
        fread(&budget, sizeof(float), 1, fp) != 1 ||
        count < 0 || count > MAX_TRANSACTIONS ||
        id < 1 || budget < 0) {

        printf("\nError: Invalid backup file.\n");
        fclose(fp);
        return;
    }

    if (fread(backupTransactions, sizeof(Transaction),
              (size_t)count, fp) != (size_t)count) {

        printf("\nError: Backup data is incomplete.\n");
        fclose(fp);
        return;
    }

    fclose(fp);

    transactionCount = count;
    nextId = id;
    monthlyBudget = budget;

    for (int i = 0; i < count; i++) {
        transactions[i] = backupTransactions[i];
    }

    saveData();

    printf("\nData restored successfully!\n");
    printf("Your previous transactions are back.\n");
}
