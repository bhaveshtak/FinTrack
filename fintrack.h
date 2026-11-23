
#ifndef FINTRACK_H
#define FINTRACK_H

#define MAX_TRANSACTIONS 1000
#define TEXT_SIZE 60

typedef struct {
    int id;
    int type;
    float amount;
    char category[TEXT_SIZE];
    char description[TEXT_SIZE];
    char date[11];
} Transaction;

extern Transaction transactions[MAX_TRANSACTIONS];
extern int transactionCount;
extern int nextId;
extern float monthlyBudget;

void addTransaction(int type);
void viewTransactions(void);
void editTransaction(void);
void deleteTransaction(void);
void searchTransactions(void);

void showDashboard(void);
void monthlyReport(void);
void categoryReport(void);
void setBudget(void);

void saveData(void);
void loadData(void);
void exportCSV(void);
void backupData(void);
void restoreData(void);

int readInt(const char *prompt, int min, int max);
float readAmount(const char *prompt);
void readText(const char *prompt, char *output, int size);
void readDate(char *date);
void pauseScreen(void);

#endif
