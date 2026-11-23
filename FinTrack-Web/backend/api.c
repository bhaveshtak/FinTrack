
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>

#include "api.h"
#include "../../fintrack.h"

static void json_error(char *response, int size, const char *message) {
    snprintf(response, size,
             "{\"success\":false,\"message\":\"%s\"}",
             message);
}

static void json_escape(char *output, int size, const char *input) {
    int j = 0;

    for (int i = 0; input[i] && j < size - 2; i++) {
        unsigned char c = (unsigned char)input[i];

        if (c == '"' || c == '\\') {
            output[j++] = '\\';
            output[j++] = (char)c;
        } else if (c == '\n') {
            output[j++] = '\\';
            output[j++] = 'n';
        } else if (c == '\r') {
            output[j++] = '\\';
            output[j++] = 'r';
        } else if (c == '\t') {
            output[j++] = '\\';
            output[j++] = 't';
        } else if (c >= 32) {
            output[j++] = (char)c;
        }
    }

    output[j] = '\0';
}

/* Read a string value from a simple JSON object. */
static int get_json_string(const char *body,
                           const char *key,
                           char *output,
                           int output_size) {
    char search[100];
    snprintf(search, sizeof(search), "\"%s\"", key);

    const char *p = strstr(body, search);
    if (!p) return 0;

    p = strchr(p + strlen(search), ':');
    if (!p) return 0;

    p++;
    while (*p && isspace((unsigned char)*p)) p++;

    if (*p != '"') return 0;
    p++;

    int j = 0;

    while (*p && *p != '"' && j < output_size - 1) {
        if (*p == '\\' && p[1]) {
            p++;
            if (*p == 'n') output[j++] = '\n';
            else if (*p == 'r') output[j++] = '\r';
            else if (*p == 't') output[j++] = '\t';
            else output[j++] = *p;
        } else {
            output[j++] = *p;
        }
        p++;
    }

    output[j] = '\0';
    return *p == '"';
}

/* Read a numeric value from a simple JSON object. */
static int get_json_number(const char *body,
                           const char *key,
                           double *value) {
    char search[100];
    snprintf(search, sizeof(search), "\"%s\"", key);

    const char *p = strstr(body, search);
    if (!p) return 0;

    p = strchr(p + strlen(search), ':');
    if (!p) return 0;

    p++;
    while (*p && isspace((unsigned char)*p)) p++;

    char *end;
    double number = strtod(p, &end);

    if (p == end) return 0;

    *value = number;
    return 1;
}

static int valid_api_date(const char *date) {
    int year, month, day;
    char extra;

    if (strlen(date) != 10 ||
        sscanf(date, "%4d-%2d-%2d%c",
               &year, &month, &day, &extra) != 3)
        return 0;

    if (year < 2000 || year > 2100 ||
        month < 1 || month > 12 ||
        day < 1 || day > 31)
        return 0;

    int leap = (year % 400 == 0) ||
               (year % 4 == 0 && year % 100 != 0);

    int days[] = {
        0, 31, 28, 31, 30, 31, 30,
        31, 31, 30, 31, 30, 31
    };

    if (leap) days[2] = 29;

    return day <= days[month];
}

static int find_api_transaction(int id) {
    for (int i = 0; i < transactionCount; i++) {
        if (transactions[i].id == id)
            return i;
    }
    return -1;
}

static void send_transactions(char *response, int size) {
    int used = snprintf(response, size,
                        "{\"success\":true,\"transactions\":[");

    for (int i = 0; i < transactionCount && used < size - 300; i++) {
        Transaction *t = &transactions[i];

        char category[TEXT_SIZE * 2];
        char description[TEXT_SIZE * 2];

        json_escape(category, sizeof(category), t->category);
        json_escape(description, sizeof(description), t->description);

        int written = snprintf(
            response + used, size - used,
            "%s{\"id\":%d,\"type\":\"%s\",\"amount\":%.2f,"
            "\"category\":\"%s\",\"description\":\"%s\","
            "\"date\":\"%s\"}",
            i == 0 ? "" : ",",
            t->id,
            t->type == 1 ? "Income" : "Expense",
            t->amount,
            category,
            description,
            t->date
        );

        if (written < 0 || written >= size - used)
            break;

        used += written;
    }

    if (used < size - 2) {
        snprintf(response + used, size - used, "]}");
    } else {
        json_error(response, size, "Response is too large");
    }
}

static void send_dashboard(char *response, int size) {
    double income = 0;
    double expense = 0;

    for (int i = 0; i < transactionCount; i++) {
        if (transactions[i].type == 1)
            income += transactions[i].amount;
        else
            expense += transactions[i].amount;
    }

    double balance = income - expense;
    double savingsRate = income > 0
        ? (balance / income) * 100
        : 0;

    snprintf(response, size,
        "{\"success\":true,"
        "\"totalIncome\":%.2f,"
        "\"totalExpense\":%.2f,"
        "\"balance\":%.2f,"
        "\"savingsRate\":%.2f,"
        "\"monthlyBudget\":%.2f,"
        "\"transactionCount\":%d}",
        income, expense, balance, savingsRate,
        monthlyBudget, transactionCount
    );
}

/* ===== FINANCIAL REPORT HELPERS ===== */

static int get_report_month_year(
    const char *body,
    int *month,
    int *year
) {
    double m, y;

    if (!get_json_number(body, "month", &m) ||
        !get_json_number(body, "year", &y)) {
        return 0;
    }

    if (m < 1 || m > 12 || y < 2000 || y > 2100 ||
        m != (int)m || y != (int)y) {
        return 0;
    }

    *month = (int)m;
    *year = (int)y;
    return 1;
}

static int transaction_matches_month(
    const Transaction *t,
    int month,
    int year
) {
    int transaction_year, transaction_month;

    if (sscanf(t->date, "%4d-%2d",
               &transaction_year, &transaction_month) != 2) {
        return 0;
    }

    return transaction_year == year &&
           transaction_month == month;
}

static void send_monthly_report(
    const char *body,
    char *response,
    int size,
    int *status_code
) {
    int month, year;
    double income = 0;
    double expense = 0;
    int count = 0;

    if (!get_report_month_year(body, &month, &year)) {
        *status_code = 400;
        json_error(response, size, "Invalid month or year");
        return;
    }

    for (int i = 0; i < transactionCount; i++) {
        Transaction *t = &transactions[i];

        if (!transaction_matches_month(t, month, year))
            continue;

        count++;

        if (t->type == 1)
            income += t->amount;
        else if (t->type == 2)
            expense += t->amount;
    }

    snprintf(
        response,
        size,
        "{\"success\":true,"
        "\"month\":%d,"
        "\"year\":%d,"
        "\"totalIncome\":%.2f,"
        "\"totalExpense\":%.2f,"
        "\"balance\":%.2f,"
        "\"transactionCount\":%d}",
        month,
        year,
        income,
        expense,
        income - expense,
        count
    );
}

static void send_category_report(
    const char *body,
    char *response,
    int size,
    int *status_code
) {
    int month, year;

    if (!get_report_month_year(body, &month, &year)) {
        *status_code = 400;
        json_error(response, size, "Invalid month or year");
        return;
    }

    typedef struct {
        char category[TEXT_SIZE];
        double amount;
    } CategoryTotal;

    CategoryTotal totals[MAX_TRANSACTIONS];
    int category_count = 0;

    for (int i = 0; i < transactionCount; i++) {
        Transaction *t = &transactions[i];

        if (t->type != 2 ||
            !transaction_matches_month(t, month, year)) {
            continue;
        }

        int found = -1;

        for (int j = 0; j < category_count; j++) {
            if (strcmp(totals[j].category, t->category) == 0) {
                found = j;
                break;
            }
        }

        if (found >= 0) {
            totals[found].amount += t->amount;
        } else if (category_count < MAX_TRANSACTIONS) {
            snprintf(
                totals[category_count].category,
                TEXT_SIZE,
                "%s",
                t->category
            );

            totals[category_count].amount = t->amount;
            category_count++;
        }
    }

    int used = snprintf(
        response,
        size,
        "{\"success\":true,\"month\":%d,\"year\":%d,\"categories\":[",
        month,
        year
    );

    for (int i = 0; i < category_count && used < size - 200; i++) {
        char escaped[TEXT_SIZE * 2];

        json_escape(
            escaped,
            sizeof(escaped),
            totals[i].category
        );

        int written = snprintf(
            response + used,
            size - used,
            "%s{\"category\":\"%s\",\"amount\":%.2f}",
            i == 0 ? "" : ",",
            escaped,
            totals[i].amount
        );

        if (written < 0 || written >= size - used) {
            *status_code = 500;
            json_error(response, size, "Report response too large");
            return;
        }

        used += written;
    }

    if (used < size - 2) {
        snprintf(response + used, size - used, "]}");
    } else {
        *status_code = 500;
        json_error(response, size, "Report response too large");
    }
}

void handle_api_request(
    const char *method,
    const char *path,
    const char *body,
    char *response,
    int response_size,
    int *status_code
) {
    *status_code = 200;

    /* GET: All transactions */
    if (strcmp(method, "GET") == 0 &&
        strcmp(path, "/api/transactions") == 0) {
        send_transactions(response, response_size);
        return;
    }

    /* GET: Dashboard */
    if (strcmp(method, "GET") == 0 &&
        strcmp(path, "/api/dashboard") == 0) {
        send_dashboard(response, response_size);
        return;
    }

    /* POST: Add transaction */
    if (strcmp(method, "POST") == 0 &&
        strcmp(path, "/api/transactions") == 0) {
        char type[20], category[TEXT_SIZE];
        char description[TEXT_SIZE], date[11];
        double amount;

        if (transactionCount >= MAX_TRANSACTIONS) {
            *status_code = 400;
            json_error(response, response_size,
                       "Transaction limit reached");
            return;
        }

        if (!get_json_string(body, "type", type, sizeof(type)) ||
            !get_json_number(body, "amount", &amount) ||
            !get_json_string(body, "category", category, sizeof(category)) ||
            !get_json_string(body, "description", description, sizeof(description)) ||
            !get_json_string(body, "date", date, sizeof(date))) {
            *status_code = 400;
            json_error(response, response_size,
                       "Missing or invalid transaction fields");
            return;
        }

        if ((strcmp(type, "Income") != 0 &&
             strcmp(type, "Expense") != 0) ||
            amount <= 0 || amount > 100000000.0 ||
            !valid_api_date(date)) {
            *status_code = 400;
            json_error(response, response_size,
                       "Invalid type, amount or date");
            return;
        }

        Transaction *t = &transactions[transactionCount];

        t->id = nextId++;
        t->type = strcmp(type, "Income") == 0 ? 1 : 2;
        t->amount = (float)amount;

        snprintf(t->category, TEXT_SIZE, "%s",
                 category[0] ? category : "General");
        snprintf(t->description, TEXT_SIZE, "%s", description);
        snprintf(t->date, sizeof(t->date), "%s", date);

        transactionCount++;
        saveData();

        snprintf(response, response_size,
                 "{\"success\":true,\"message\":\"Transaction added successfully\","
                 "\"id\":%d}", t->id);
        return;
    }

    /* POST: Update monthly budget */
    if (strcmp(method, "POST") == 0 &&
        strcmp(path, "/api/budget") == 0) {
        double budget;

        if (!get_json_number(body, "budget", &budget) ||
            budget < 0 || budget > 100000000.0) {
            *status_code = 400;
            json_error(response, response_size,
                       "Invalid budget amount");
            return;
        }

        monthlyBudget = (float)budget;
        saveData();

        snprintf(response, response_size,
                 "{\"success\":true,\"message\":\"Budget saved successfully\"}");
        return;
    }

    /* POST: Monthly financial report */
    if (strcmp(method, "POST") == 0 &&
        strcmp(path, "/api/reports/monthly") == 0) {

        send_monthly_report(
            body,
            response,
            response_size,
            status_code
        );
        return;
    }

    /* POST: Category-wise expense report */
    if (strcmp(method, "POST") == 0 &&
        strcmp(path, "/api/reports/categories") == 0) {

        send_category_report(
            body,
            response,
            response_size,
            status_code
        );
        return;
    }

    /* PUT or DELETE: /api/transactions/{id} */
    if (strncmp(path, "/api/transactions/", 18) == 0) {
        char *end;
        long id = strtol(path + 18, &end, 10);

        if (id <= 0 || *end != '\0') {
            *status_code = 400;
            json_error(response, response_size, "Invalid transaction ID");
            return;
        }

        int index = find_api_transaction((int)id);

        if (index == -1) {
            *status_code = 404;
            json_error(response, response_size, "Transaction not found");
            return;
        }

        if (strcmp(method, "DELETE") == 0) {
            for (int i = index; i < transactionCount - 1; i++)
                transactions[i] = transactions[i + 1];

            transactionCount--;
            saveData();

            snprintf(response, response_size,
                     "{\"success\":true,\"message\":\"Transaction deleted successfully\"}");
            return;
        }

        if (strcmp(method, "PUT") == 0) {
            Transaction *t = &transactions[index];

            double amount;
            char type[20], category[TEXT_SIZE];
            char description[TEXT_SIZE], date[11];

            if (!get_json_string(body, "type", type, sizeof(type)) ||
                !get_json_number(body, "amount", &amount) ||
                !get_json_string(body, "category", category, sizeof(category)) ||
                !get_json_string(body, "description", description, sizeof(description)) ||
                !get_json_string(body, "date", date, sizeof(date))) {
                *status_code = 400;
                json_error(response, response_size,
                           "Missing or invalid transaction fields");
                return;
            }

            if ((strcmp(type, "Income") != 0 &&
                 strcmp(type, "Expense") != 0) ||
                amount <= 0 || amount > 100000000.0 ||
                !valid_api_date(date)) {
                *status_code = 400;
                json_error(response, response_size,
                           "Invalid transaction details");
                return;
            }

            t->type = strcmp(type, "Income") == 0 ? 1 : 2;
            t->amount = (float)amount;

            snprintf(t->category, TEXT_SIZE, "%s",
                     category[0] ? category : "General");
            snprintf(t->description, TEXT_SIZE, "%s", description);
            snprintf(t->date, sizeof(t->date), "%s", date);

            saveData();

            snprintf(response, response_size,
                     "{\"success\":true,\"message\":\"Transaction updated successfully\"}");
            return;
        }
    }

    *status_code = 404;
    json_error(response, response_size, "API endpoint not found");
}
