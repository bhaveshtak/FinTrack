
const API = "/api";

let transactions = [];
let dashboard = {};
let toastTimer;

const $ = id => document.getElementById(id);

const money = value => "₹" + Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

/* API REQUEST */


/* API REQUEST */



/* SUPABASE DATABASE API */

function getCurrentMonth() {
    const now = new Date();

    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
}

async function getLoggedInUser() {
    const { data, error } =
        await window.supabaseClient.auth.getSession();

    if (error) throw error;

    if (!data.session) {
        throw new Error("Please login first.");
    }

    return data.session.user;
}

function normalizeTransaction(row) {
    return {
        id: row.id,
        description: row.description,
        title: row.description,
        type: row.type.toLowerCase() === "income"
            ? "Income"
            : "Expense",
        category: row.category,
        amount: Number(row.amount),
        date: row.transaction_date,
        notes: ""
    };
}

async function api(url, options = {}) {
    const user = await getLoggedInUser();
    const method = (options.method || "GET").toUpperCase();

    const body = options.body
        ? JSON.parse(options.body)
        : {};

    // GET TRANSACTIONS
    if (url === "/transactions" && method === "GET") {
        const { data, error } = await window.supabaseClient
            .from("transactions")
            .select("*")
            .eq("user_id", user.id)
            .order("transaction_date", { ascending: false });

        if (error) throw error;

        return {
            success: true,
            transactions: (data || []).map(normalizeTransaction)
        };
    }

    // GET DASHBOARD
    if (url === "/dashboard" && method === "GET") {
        const { data: rows, error } = await window.supabaseClient
            .from("transactions")
            .select("type, amount")
            .eq("user_id", user.id);

        if (error) throw error;

        const { data: budgetRow, error: budgetError } =
            await window.supabaseClient
                .from("budgets")
                .select("amount")
                .eq("user_id", user.id)
                .eq("month_start", getCurrentMonth())
                .maybeSingle();

        if (budgetError) throw budgetError;

        let totalIncome = 0;
        let totalExpense = 0;

        (rows || []).forEach(row => {
            if (row.type.toLowerCase() === "income") {
                totalIncome += Number(row.amount);
            } else {
                totalExpense += Number(row.amount);
            }
        });

        const balance = totalIncome - totalExpense;

        return {
            success: true,
            totalIncome,
            totalExpense,
            balance,
            savingsRate: totalIncome > 0
                ? (balance / totalIncome) * 100
                : 0,
            monthlyBudget: Number(budgetRow?.amount || 0)
        };
    }

    // ADD TRANSACTION
    if (url === "/transactions" && method === "POST") {
        const transaction = {
            user_id: user.id,
            description: body.description || body.title,
            type: String(body.type).toLowerCase() === "income"
                ? "Income"
                : "Expense",
            category: body.category,
            amount: Number(body.amount),
            transaction_date: body.date
        };

        if (
            !transaction.description ||
            !["Income", "Expense"].includes(transaction.type) ||
            !transaction.category ||
            !Number.isFinite(transaction.amount) ||
            transaction.amount <= 0 ||
            !transaction.transaction_date
        ) {
            throw new Error("Invalid transaction details.");
        }

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .insert(transaction)
            .select()
            .single();

        if (error) throw error;

        return {
            success: true,
            transaction: normalizeTransaction(data)
        };
    }

    // UPDATE / DELETE TRANSACTION
    const transactionMatch = url.match(/^\/transactions\/([^/]+)$/);

    if (transactionMatch && method === "PUT") {
        const id = decodeURIComponent(transactionMatch[1]);

        const updates = {
            description: body.description || body.title,
            type: String(body.type).toLowerCase() === "income"
                ? "Income"
                : "Expense",
            category: body.category,
            amount: Number(body.amount),
            transaction_date: body.date
        };

        if (
            !updates.description ||
            !updates.category ||
            !Number.isFinite(updates.amount) ||
            updates.amount <= 0 ||
            !updates.transaction_date
        ) {
            throw new Error("Invalid transaction details.");
        }

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .update(updates)
            .eq("id", id)
            .eq("user_id", user.id)
            .select()
            .single();

        if (error) throw error;

        return {
            success: true,
            transaction: normalizeTransaction(data)
        };
    }

    if (transactionMatch && method === "DELETE") {
        const id = decodeURIComponent(transactionMatch[1]);

        const { error } = await window.supabaseClient
            .from("transactions")
            .delete()
            .eq("id", id)
            .eq("user_id", user.id);

        if (error) throw error;

        return { success: true };
    }

    // SAVE MONTHLY BUDGET
    if (url === "/budget" && method === "POST") {
        const amount = Number(body.budget);

        if (!Number.isFinite(amount) || amount < 0) {
            throw new Error("Invalid budget amount.");
        }

        const { error } = await window.supabaseClient
            .from("budgets")
            .upsert({
                user_id: user.id,
                month_start: getCurrentMonth(),
                amount
            }, {
                onConflict: "user_id,month_start"
            });

        if (error) throw error;

        return { success: true };
    }

    // MONTHLY REPORT
    if (url === "/reports/monthly" && method === "POST") {
        const year = Number(body.year);
        const month = Number(body.month);

        if (!Number.isInteger(year) || !Number.isInteger(month) ||
            month < 1 || month > 12) {
            throw new Error("Invalid month or year.");
        }

        const monthKey =
            `${year}-${String(month).padStart(2, "0")}`;

        const endDate =
            `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}-01`;

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .select("type, amount")
            .eq("user_id", user.id)
            .gte("transaction_date", `${monthKey}-01`)
            .lt("transaction_date", endDate);

        if (error) throw error;

        const rows = data || [];

        const totalIncome = rows
            .filter(t => t.type.toLowerCase() === "income")
            .reduce((sum, t) => sum + Number(t.amount), 0);

        const totalExpense = rows
            .filter(t => t.type.toLowerCase() === "expense")
            .reduce((sum, t) => sum + Number(t.amount), 0);

        return {
            success: true,
            totalIncome,
            totalExpense,
            balance: totalIncome - totalExpense,
            transactionCount: rows.length
        };
    }

    // CATEGORY REPORT
    if (url === "/reports/categories" && method === "POST") {
        const year = Number(body.year);
        const month = Number(body.month);

        if (!Number.isInteger(year) || !Number.isInteger(month) ||
            month < 1 || month > 12) {
            throw new Error("Invalid month or year.");
        }

        const monthKey =
            `${year}-${String(month).padStart(2, "0")}`;

        const endDate =
            `${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2, "0")}-01`;

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .select("category, amount")
            .eq("user_id", user.id)
            .eq("type", "Expense")
            .gte("transaction_date", `${monthKey}-01`)
            .lt("transaction_date", endDate);

        if (error) throw error;

        const totals = {};

        (data || []).forEach(row => {
            totals[row.category] =
                (totals[row.category] || 0) + Number(row.amount);
        });

        return {
            success: true,
            categories: Object.entries(totals).map(
                ([category, amount]) => ({ category, amount })
            )
        };
    }

    throw new Error(`Unsupported API request: ${method} ${url}`);
}

    // GET TRANSACTIONS
    if (url === "/transactions" && method === "GET") {
        const { data, error } = await window.supabaseClient
            .from("transactions")
            .select("*")
            .eq("user_id", user.id)
            .order("date", { ascending: false });

        if (error) throw error;

        return {
            success: true,
            transactions: (data || []).map(normalizeTransaction)
        };
    }

    // GET DASHBOARD
    if (url === "/dashboard" && method === "GET") {
        const { data: rows, error } = await window.supabaseClient
            .from("transactions")
            .select("*")
            .eq("user_id", user.id);

        if (error) throw error;

        const { data: budgetRow, error: budgetError } =
            await window.supabaseClient
                .from("budgets")
                .select("amount")
                .eq("user_id", user.id)
                .eq("month", getCurrentMonth())
                .maybeSingle();

        if (budgetError) throw budgetError;

        let totalIncome = 0;
        let totalExpense = 0;

        (rows || []).forEach(row => {
            if (row.type === "income") {
                totalIncome += Number(row.amount);
            } else {
                totalExpense += Number(row.amount);
            }
        });

        const balance = totalIncome - totalExpense;

        return {
            success: true,
            totalIncome,
            totalExpense,
            balance,
            savingsRate: totalIncome > 0
                ? (balance / totalIncome) * 100
                : 0,
            monthlyBudget: Number(budgetRow?.amount || 0)
        };
    }

    // ADD TRANSACTION
    if (url === "/transactions" && method === "POST") {
        const transaction = {
            user_id: user.id,
            title: body.description || body.title,
            type: String(body.type).toLowerCase(),
            category: body.category,
            amount: Number(body.amount),
            date: body.date,
            notes: body.notes || ""
        };

        if (
            !transaction.title ||
            !["income", "expense"].includes(transaction.type) ||
            !transaction.category ||
            !Number.isFinite(transaction.amount) ||
            transaction.amount <= 0 ||
            !transaction.date
        ) {
            throw new Error("Invalid transaction details.");
        }

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .insert(transaction)
            .select()
            .single();

        if (error) throw error;

        return {
            success: true,
            transaction: normalizeTransaction(data)
        };
    }

    // UPDATE TRANSACTION
    const transactionMatch = url.match(/^\/transactions\/([^/]+)$/);

    if (transactionMatch && method === "PUT") {
        const id = decodeURIComponent(transactionMatch[1]);

        const updates = {
            title: body.description || body.title,
            type: String(body.type).toLowerCase(),
            category: body.category,
            amount: Number(body.amount),
            date: body.date
        };

        if (
            !updates.title ||
            !["income", "expense"].includes(updates.type) ||
            !updates.category ||
            !Number.isFinite(updates.amount) ||
            updates.amount <= 0 ||
            !updates.date
        ) {
            throw new Error("Invalid transaction details.");
        }

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .update(updates)
            .eq("id", id)
            .eq("user_id", user.id)
            .select()
            .single();

        if (error) throw error;

        return {
            success: true,
            transaction: normalizeTransaction(data)
        };
    }

    // DELETE TRANSACTION
    if (transactionMatch && method === "DELETE") {
        const id = decodeURIComponent(transactionMatch[1]);

        const { error } = await window.supabaseClient
            .from("transactions")
            .delete()
            .eq("id", id)
            .eq("user_id", user.id);

        if (error) throw error;

        return { success: true };
    }

    // SAVE MONTHLY BUDGET
    if (url === "/budget" && method === "POST") {
        const { error } = await window.supabaseClient
            .from("budgets")
            .upsert({
                user_id: user.id,
                month: getCurrentMonth(),
                amount: Number(body.budget)
            }, {
                onConflict: "user_id,month"
            });

        if (error) throw error;

        return { success: true };
    }

    // MONTHLY REPORT
    if (url === "/reports/monthly" && method === "POST") {
        const monthKey =
            `${body.year}-${String(body.month).padStart(2, "0")}`;

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .select("*")
            .eq("user_id", user.id)
            .gte("date", `${monthKey}-01`)
            .lt(
                "date",
                new Date(body.year, body.month, 1)
                    .toISOString()
                    .slice(0, 10)
            );

        if (error) throw error;

        const rows = data || [];

        const totalIncome = rows
            .filter(t => t.type === "income")
            .reduce((sum, t) => sum + Number(t.amount), 0);

        const totalExpense = rows
            .filter(t => t.type === "expense")
            .reduce((sum, t) => sum + Number(t.amount), 0);

        return {
            success: true,
            totalIncome,
            totalExpense,
            balance: totalIncome - totalExpense,
            transactionCount: rows.length
        };
    }

    // CATEGORY REPORT
    if (url === "/reports/categories" && method === "POST") {
        const monthKey =
            `${body.year}-${String(body.month).padStart(2, "0")}`;

        const endDate = new Date(body.year, body.month, 1)
            .toISOString()
            .slice(0, 10);

        const { data, error } = await window.supabaseClient
            .from("transactions")
            .select("category, amount")
            .eq("user_id", user.id)
            .eq("type", "expense")
            .gte("date", `${monthKey}-01`)
            .lt("date", endDate);

        if (error) throw error;

        const totals = {};

        (data || []).forEach(row => {
            totals[row.category] =
                (totals[row.category] || 0) + Number(row.amount);
        });

        return {
            success: true,
            categories: Object.entries(totals).map(
                ([category, amount]) => ({ category, amount })
            )
        };
    }

    throw new Error(`Unsupported API request: ${method} ${url}`);
}



/* NOTIFICATION */

function notify(message) {
    $("toast").textContent = message;
    $("toast").classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        $("toast").classList.remove("show");
    }, 2500);
}

/* PAGE NAVIGATION */

function showPage(page) {
    document.querySelectorAll(".page").forEach(section => {
        section.classList.add("hidden");
    });

    $(page + "-page").classList.remove("hidden");

    document.querySelectorAll(".nav-item").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.page === page
        );
    });

    $("page-title").textContent =
        page.charAt(0).toUpperCase() + page.slice(1);

    if (page === "transactions") renderTransactions();
    if (page === "budget") renderBudget();

    if (page === "reports") {
        generateReport();
    }
}

/* LOAD DATA */



async function refreshData() {
    const [transactionData, dashboardData] = await Promise.all([
        api("/transactions"),
        api("/dashboard")
    ]);

    transactions = transactionData.transactions || [];
    dashboard = dashboardData;

    renderDashboard();
    populateCategoryFilter();
    renderTransactions();
    renderBudget();

    // Monthly Financial Insights
    renderMonthlyInsights();
    renderSavingsGoal();
}


/* DASHBOARD */

function renderDashboard() {

    $("total-income").textContent = money(dashboard.totalIncome);
    $("total-expense").textContent = money(dashboard.totalExpense);
    $("balance").textContent = money(dashboard.balance);

    $("savings-rate").textContent =
        Number(dashboard.savingsRate || 0).toFixed(1) + "%";

    const recent = [...transactions].reverse().slice(0, 5);

    $("recent-list").innerHTML = recent.length
        ? recent.map(t => `
            <tr>
                <td>${escapeHTML(t.description || "Transaction")}</td>
                <td>${escapeHTML(t.category)}</td>
                <td>${escapeHTML(t.date)}</td>
                <td class="${t.type === "Income" ? "income" : "expense"}">
                    ${t.type === "Income" ? "+" : "-"}${money(t.amount)}
                </td>
                <td>
                    <span class="type-pill ${t.type === "Expense" ? "expense-pill" : ""}">
                        ${escapeHTML(t.type)}
                    </span>
                </td>
            </tr>
        `).join("")
        : `<tr><td colspan="5" class="empty">No transactions yet. Add your first transaction!</td></tr>`;

    // UPDATE DASHBOARD CHARTS
    renderDashboardCharts();
}

/* DASHBOARD CHARTS */

function renderDashboardCharts() {
    renderMonthlyChart();
    renderDashboardCategoryChart();
}

/* MONTHLY INCOME VS EXPENSE CHART */

function renderMonthlyChart() {

    const chart = $("monthly-chart");

    if (!chart) return;

    const today = new Date();
    const months = [];

    for (let i = 5; i >= 0; i--) {

        const date = new Date(
            today.getFullYear(),
            today.getMonth() - i,
            1
        );

        const year = date.getFullYear();
        const month = date.getMonth();

        const key = `${year}-${String(month + 1).padStart(2, "0")}`;

        months.push({
            key,
            label: date.toLocaleString("en-IN", {
                month: "short"
            }),
            income: 0,
            expense: 0
        });
    }

    transactions.forEach(transaction => {

        const monthData = months.find(item =>
            item.key === String(transaction.date).slice(0, 7)
        );

        if (!monthData) return;

        if (transaction.type === "Income") {
            monthData.income += Number(transaction.amount);
        } else if (transaction.type === "Expense") {
            monthData.expense += Number(transaction.amount);
        }
    });

    const maxAmount = Math.max(
        1,
        ...months.flatMap(item => [
            item.income,
            item.expense
        ])
    );

    chart.innerHTML = `
        <div class="chart-legend">
            <span><i class="legend-income"></i> Income</span>
            <span><i class="legend-expense"></i> Expenses</span>
        </div>

        <div class="monthly-bars">

            ${months.map(item => {

                const incomeHeight =
                    (item.income / maxAmount) * 100;

                const expenseHeight =
                    (item.expense / maxAmount) * 100;

                return `
                    <div class="monthly-bar-group">

                        <div class="bar-values">

                            <div
                                class="monthly-bar income-bar"
                                style="height:${Math.max(2, incomeHeight)}%"
                                title="Income: ${money(item.income)}">
                            </div>

                            <div
                                class="monthly-bar expense-bar"
                                style="height:${Math.max(2, expenseHeight)}%"
                                title="Expenses: ${money(item.expense)}">
                            </div>

                        </div>

                        <span class="month-label">
                            ${item.label}
                        </span>

                    </div>
                `;

            }).join("")}

        </div>
    `;
}

/* CATEGORY-WISE EXPENSE CHART */

function renderDashboardCategoryChart() {

    const chart = $("dashboard-category-chart");

    if (!chart) return;

    const categoryTotals = {};

    transactions.forEach(transaction => {

        if (transaction.type !== "Expense") return;

        const category = transaction.category || "Other";

        categoryTotals[category] =
            (categoryTotals[category] || 0) +
            Number(transaction.amount);
    });

    const categories = Object.entries(categoryTotals)
        .map(([category, amount]) => ({
            category,
            amount
        }))
        .sort((a, b) => b.amount - a.amount);

    if (categories.length === 0) {

        chart.innerHTML = `
            <p class="empty">
                No expense data available yet.
            </p>
        `;

        return;
    }

    const total = categories.reduce(
        (sum, item) => sum + item.amount,
        0
    );

    chart.innerHTML = categories.map(item => {

        const percentage = total > 0
            ? (item.amount / total) * 100
            : 0;

        return `
            <div class="dashboard-category-item">

                <div class="dashboard-category-info">

                    <strong>
                        ${escapeHTML(item.category)}
                    </strong>

                    <span>${money(item.amount)}</span>

                </div>

                <div class="dashboard-category-track">

                    <div
                        class="dashboard-category-fill"
                        style="width:${percentage}%">
                    </div>

                </div>

                <small>${percentage.toFixed(1)}% of expenses</small>

            </div>
        `;

    }).join("");
}

/* TRANSACTIONS */

function renderTransactions() {

    const keyword = $("search").value.toLowerCase().trim();

    const filtered = [...transactions].reverse().filter(t =>
        [t.category, t.description, t.type, t.date]
            .join(" ").toLowerCase().includes(keyword)
    );

    $("transaction-list").innerHTML = filtered.length
        ? filtered.map(t => `
            <tr>
                <td>${escapeHTML(t.description || "Transaction")}</td>
                <td>${escapeHTML(t.category)}</td>
                <td>${escapeHTML(t.date)}</td>
                <td class="${t.type === "Income" ? "income" : "expense"}">
                    ${t.type === "Income" ? "+" : "-"}${money(t.amount)}
                </td>
                <td>
                    <span class="type-pill ${t.type === "Expense" ? "expense-pill" : ""}">
                        ${escapeHTML(t.type)}
                    </span>
                </td>
                <td>
                    <button class="action-btn" data-edit="${t.id}">Edit</button>
                    <button class="action-btn delete-btn" data-delete="${t.id}">Delete</button>
                </td>
            </tr>
        `).join("")
        : `<tr><td colspan="6" class="empty">No matching transactions found.</td></tr>`;
}


function renderMonthlyInsights() {
    const now = new Date();

    const currentMonth =
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    const monthlyTransactions = transactions.filter(t =>
        String(t.date || "").trim().startsWith(currentMonth)
    );

    const income = monthlyTransactions
        .filter(t => String(t.type).trim().toLowerCase() === "income")
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const expense = monthlyTransactions
        .filter(t => String(t.type).trim().toLowerCase() === "expense")
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    const savings = income - expense;
    const spendingRate = income > 0
        ? (expense / income) * 100
        : 0;

    $("insight-income").textContent = money(income);
    $("insight-expense").textContent = money(expense);
    $("insight-savings").textContent = money(savings);
    $("insight-spending-rate").textContent =
        spendingRate.toFixed(1) + "%";

    $("insight-status").textContent =
        savings >= 0 ? "Good Financial Health" : "Spending Exceeds Income";

    $("insight-message").textContent =
        savings >= 0
            ? "Great! Your income is higher than your expenses this month."
            : "Your expenses are higher than your income. Try reducing spending.";
}


function renderSavingsGoal() {

    const goal = Number(
        localStorage.getItem("fintrack-savings-goal") || 0
    );

    const now = new Date();

    const currentMonth =
        `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    let income = 0;
    let expense = 0;

    transactions
        .filter(t => String(t.date || "").startsWith(currentMonth))
        .forEach(t => {
            const amount = Number(t.amount) || 0;

            if (t.type === "Income") {
                income += amount;
            } else if (t.type === "Expense") {
                expense += amount;
            }
        });

    const savings = income - expense;
    const remaining = Math.max(0, goal - savings);

    const percentage = goal > 0
        ? Math.min(100, Math.max(0, (savings / goal) * 100))
        : 0;

    $("savings-goal-input").value = goal || "";

    $("current-savings").textContent = money(savings);
    $("target-savings").textContent = money(goal);
    $("remaining-savings").textContent = money(remaining);

    $("savings-goal-percentage").textContent =
        `${percentage.toFixed(1)}%`;

    $("savings-progress-fill").style.width =
        `${percentage}%`;

    const message = $("savings-goal-message");

    if (goal <= 0) {
        message.textContent =
            "Set your monthly savings goal to get started.";
    } else if (savings >= goal) {
        message.textContent =
            "Congratulations! 🎉 You achieved your monthly savings goal!";
    } else if (savings <= 0) {
        message.textContent =
            "Your savings are currently zero or negative. Try reducing expenses.";
    } else {
        message.textContent =
            `${money(remaining)} more needed to reach your savings goal. Keep going!`;
    }
}


/* BUDGET */


function renderBudget() {

    const budget = Number(dashboard.monthlyBudget || 0);

    // Calculate current month's expenses
    const today = new Date();

    const currentMonth =
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

    const spent = transactions
        .filter(t =>
            t.type === "Expense" &&
            String(t.date).slice(0, 7) === currentMonth
        )
        .reduce((total, t) => total + Number(t.amount), 0);

    const remaining = budget - spent;

    const percentage = budget > 0
        ? (spent / budget) * 100
        : 0;

    const safePercentage = Math.min(percentage, 100);

    $("budget-input").value = budget || "";
    $("budget-total").textContent = money(budget);
    $("budget-spent").textContent = money(spent);
    $("budget-remaining").textContent = money(remaining);

    // Progress bar
    const progressFill = $("budget-progress-fill");
    const percentageText = $("budget-percentage");
    const statusText = $("budget-status");

    if (!progressFill || !percentageText || !statusText) {
        return;
    }

    progressFill.style.width = safePercentage + "%";

    percentageText.textContent =
        percentage.toFixed(1) + "%";

    progressFill.classList.remove(
        "budget-warning",
        "budget-danger"
    );

    if (budget <= 0) {

        statusText.textContent =
            "Please set your monthly budget.";

        progressFill.style.width = "0%";

    } else if (percentage >= 100) {

        progressFill.classList.add("budget-danger");

        statusText.textContent =
            `Budget exceeded by ${money(spent - budget)}!`;

    } else if (percentage >= 80) {

        progressFill.classList.add("budget-warning");

        statusText.textContent =
            `Warning! Only ${money(remaining)} remaining.`;

    } else {

        statusText.textContent =
            `${money(remaining)} remaining this month.`;

    }
}


/* MONTHLY REPORT */

async function generateReport() {

    const month = Number($("report-month").value);
    const year = Number($("report-year").value);

    if (!Number.isInteger(month) || month < 1 || month > 12 ||
        !Number.isInteger(year) || year < 2000 || year > 2100) {
        notify("Please select a valid month and year.");
        return;
    }

    const requestBody = JSON.stringify({ month, year });

    try {

        const [monthlyData, categoryData] = await Promise.all([
            api("/reports/monthly", {
                method: "POST",
                body: requestBody
            }),

            api("/reports/categories", {
                method: "POST",
                body: requestBody
            })
        ]);

        $("report-income").textContent =
            money(monthlyData.totalIncome);

        $("report-expense").textContent =
            money(monthlyData.totalExpense);

        $("report-balance").textContent =
            money(monthlyData.balance);

        $("report-count").textContent =
            monthlyData.transactionCount || 0;

        renderCategoryReport(categoryData.categories || []);

    } catch (error) {
        notify("Report error: " + error.message);
    }
}

/* REPORT CATEGORY CHART */

function renderCategoryReport(categories) {

    const chart = $("category-chart");
    const table = $("category-list");

    if (!categories.length) {

        chart.innerHTML =
            `<p class="empty">No expenses found for this month.</p>`;

        table.innerHTML =
            `<tr><td colspan="2" class="empty">No expense data available.</td></tr>`;

        return;
    }

    const sorted = [...categories].sort(
        (a, b) => Number(b.amount) - Number(a.amount)
    );

    const maxAmount = Math.max(
        ...sorted.map(item => Number(item.amount))
    );

    chart.innerHTML = sorted.map(item => {

        const amount = Number(item.amount);

        const percentage = maxAmount > 0
            ? (amount / maxAmount) * 100
            : 0;

        return `
            <div class="chart-item">

                <div class="chart-info">
                    <strong>${escapeHTML(item.category)}</strong>
                    <span>${money(amount)}</span>
                </div>

                <div class="chart-track">
                    <div class="chart-bar"
                         style="width:${percentage}%"></div>
                </div>

            </div>
        `;

    }).join("");

    table.innerHTML = sorted.map(item => `
        <tr>
            <td>${escapeHTML(item.category)}</td>
            <td class="expense">${money(item.amount)}</td>
        </tr>
    `).join("");
}

/* MODAL */

function openModal(transaction = null) {

    $("transaction-form").reset();

    $("edit-id").value = transaction ? transaction.id : "";

    $("modal-title").textContent =
        transaction ? "Edit Transaction" : "Add Transaction";

    $("type").value = transaction ? transaction.type : "Income";
    $("amount").value = transaction ? transaction.amount : "";
    $("category").value = transaction ? transaction.category : "";
    $("description").value = transaction ? transaction.description : "";

    $("date").value = transaction
        ? transaction.date
        : new Date().toISOString().slice(0, 10);

    $("transaction-modal").classList.remove("hidden");
}

function closeModal() {
    $("transaction-modal").classList.add("hidden");
}

/* HTML SECURITY */

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);

}

/* EVENT LISTENERS */

$("open-add").addEventListener("click", () => openModal());

$("close-modal").addEventListener("click", closeModal);

$("transaction-modal").addEventListener("click", event => {

    if (event.target === $("transaction-modal")) {
        closeModal();
    }

});

document.querySelectorAll(".nav-item").forEach(button => {

    button.addEventListener("click", () => {
        showPage(button.dataset.page);
    });

});

document.querySelectorAll("[data-goto]").forEach(button => {

    button.addEventListener("click", () => {
        showPage(button.dataset.goto);
    });

});

$("search").addEventListener("input", renderTransactions);

$("generate-report").addEventListener("click", generateReport);

/* ADD OR UPDATE TRANSACTION */

$("transaction-form").addEventListener("submit", async event => {

    event.preventDefault();

    const id = $("edit-id").value;

    const transaction = {
        type: $("type").value,
        amount: Number($("amount").value),
        category: $("category").value.trim(),
        description: $("description").value.trim(),
        date: $("date").value
    };

    if (!transaction.category || !transaction.date ||
        !Number.isFinite(transaction.amount) ||
        transaction.amount <= 0) {

        notify("Please enter valid transaction details.");
        return;
    }

    try {

        await api(id ? `/transactions/${id}` : "/transactions", {
            method: id ? "PUT" : "POST",
            body: JSON.stringify(transaction)
        });

        closeModal();

        await refreshData();

        notify(id
            ? "Transaction updated!"
            : "Transaction added!"
        );

    } catch (error) {
        notify(error.message);
    }

});

/* EDIT OR DELETE TRANSACTION */

$("transaction-list").addEventListener("click", async event => {

    const editButton = event.target.closest("[data-edit]");
    const deleteButton = event.target.closest("[data-delete]");

    if (editButton) {

        const transaction = transactions.find(
           t => String(t.id) === String(editButton.dataset.edit)
        );

        if (transaction) openModal(transaction);
    }

    if (deleteButton) {

        const id = deleteButton.dataset.delete;

        if (!confirm("Are you sure you want to delete this transaction?")) {
            return;
        }

        try {

            await api(`/transactions/${id}`, {
                method: "DELETE"
            });

            await refreshData();

            notify("Transaction deleted!");

        } catch (error) {
            notify(error.message);
        }
    }

});

/* SAVE BUDGET */

$("save-budget").addEventListener("click", async () => {

    const budget = Number($("budget-input").value);

    if (!Number.isFinite(budget) || budget < 0 ||
        budget > 100000000) {

        notify("Enter a valid budget.");
        return;
    }

    try {

        await api("/budget", {
            method: "POST",
            body: JSON.stringify({ budget })
        });

        await refreshData();

        notify("Budget saved successfully!");

    } catch (error) {
        notify(error.message);
    }

});

/* CSV EXPORT */


/* CSV EXPORT FROM SUPABASE DATA */

$("export-csv").addEventListener("click", () => {
    try {
        const headers = [
            "Description",
            "Type",
            "Category",
            "Amount",
            "Date"
        ];

        const rows = transactions.map(t => [
            t.description,
            t.type,
            t.category,
            t.amount,
            t.date
        ]);

        const csv = [headers, ...rows]
            .map(row => row.map(value =>
                `"${String(value ?? "").replace(/"/g, '""')}"`
            ).join(","))
            .join("\n");

        const blob = new Blob(
            ["\uFEFF" + csv],
            { type: "text/csv;charset=utf-8;" }
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "FinTrack_Transactions.csv";
        link.click();

        URL.revokeObjectURL(url);

        notify("CSV exported successfully!");
    } catch (error) {
        notify("CSV export failed: " + error.message);
    }
});


/* INITIALIZE */

async function initialize() {

    const today = new Date();

    $("report-month").value = today.getMonth() + 1;
    $("report-year").value = today.getFullYear();

    try {

        await refreshData();

    } catch (error) {

        notify("Could not load FinTrack data: " + error.message);

    }

}

//initialize();
/* ===== DARK / LIGHT MODE ===== */

function applyTheme(theme) {

    document.body.classList.toggle(
        "dark-mode",
        theme === "dark"
    );

    const button = $("theme-toggle");

    if (button) {
        button.textContent =
            theme === "dark" ? "☀️ Light Mode" : "🌙 Dark Mode";
    }

    localStorage.setItem("fintrack-theme", theme);
}

function toggleTheme() {

    const isDark = document.body.classList.contains("dark-mode");

    applyTheme(isDark ? "light" : "dark");
}

$("theme-toggle").addEventListener("click", toggleTheme);

// Restore previously selected theme
applyTheme(localStorage.getItem("fintrack-theme") || "light");
/* ===== PROFILE SETTINGS ===== */

function loadProfile() {

    const savedProfile = JSON.parse(
        localStorage.getItem("fintrack-profile") || "{}"
    );

    const name = savedProfile.name || "Personal Account";
    const email = savedProfile.email || "Finance Manager";

    $("sidebar-profile-name").textContent = name;
    $("sidebar-profile-email").textContent = email;

    $("profile-avatar").textContent =
        name === "Personal Account"
            ? "FT"
            : name.trim().charAt(0).toUpperCase() || "FT";

}

function openProfileModal() {

    const savedProfile = JSON.parse(
        localStorage.getItem("fintrack-profile") || "{}"
    );

    $("profile-name").value = savedProfile.name || "";
    $("profile-email").value = savedProfile.email || "";

    $("profile-modal").classList.remove("hidden");
}

function closeProfileModal() {
    $("profile-modal").classList.add("hidden");
}

$("open-profile").addEventListener("click", openProfileModal);

$("close-profile").addEventListener("click", closeProfileModal);

$("profile-modal").addEventListener("click", event => {

    if (event.target === $("profile-modal")) {
        closeProfileModal();
    }

});

$("profile-form").addEventListener("submit", event => {

    event.preventDefault();

    const name = $("profile-name").value.trim();
    const email = $("profile-email").value.trim();

    if (!name || !email) {
        notify("Please enter your name and email.");
        return;
    }

    const profile = {
        name,
        email
    };

    localStorage.setItem(
        "fintrack-profile",
        JSON.stringify(profile)
    );

    loadProfile();
    closeProfileModal();

    notify("Profile updated successfully!");

});

// Load saved profile
loadProfile();

$("save-savings-goal").addEventListener("click", () => {

    const goal = Number($("savings-goal-input").value);

    if (!Number.isFinite(goal) || goal <= 0) {
        notify("Please enter a valid savings goal!");
        return;
    }

    localStorage.setItem("fintrack-savings-goal", goal);

    renderSavingsGoal();

    notify("Savings goal saved successfully! 🎯");
});
// ===================================
// FINTRACK - SUPABASE AUTHENTICATION
// ===================================


/* ===================================
   FINTRACK - SUPABASE AUTHENTICATION
=================================== */

let isSignupMode = false;
let currentSession = null;
let activeUserId = null;
let dashboardLoadPromise = null;

const authScreen = $("auth-screen");
const authForm = $("auth-form");
const authName = $("auth-name");
const authEmail = $("auth-email");
const authPassword = $("auth-password");
const authSubmit = $("auth-submit");
const authToggle = $("auth-toggle");
const authMessage = $("auth-message");
const authSubtitle = $("auth-subtitle");
const nameField = $("name-field");
const switchText = $("auth-switch-text");

const appContainer = document.querySelector(".app");

function showAuthMessage(message, success = false) {
    authMessage.textContent = message;
    authMessage.style.color = success ? "green" : "red";
}

function updateAuthMode() {
    isSignupMode = !isSignupMode;

    nameField.classList.toggle("hidden", !isSignupMode);
    authName.required = isSignupMode;

    authSubmit.textContent = isSignupMode
        ? "Create Account"
        : "Login";

    authToggle.textContent = isSignupMode
        ? "Login"
        : "Sign Up";

    authSubtitle.textContent = isSignupMode
        ? "Create your FinTrack account"
        : "Login to manage your finances";

    switchText.textContent = isSignupMode
        ? "Already have an account?"
        : "Don't have an account?";

    showAuthMessage("");
}

function showLoginScreen() {
    authScreen.classList.remove("hidden");

    if (appContainer) {
        appContainer.classList.add("hidden");
    }
}

async function showDashboard(session) {
    if (!session) return;

    currentSession = session;

    authScreen.classList.add("hidden");

    if (appContainer) {
        appContainer.classList.remove("hidden");
    }

    const user = session.user;

    const profileName =
        user.user_metadata?.full_name ||
        user.email?.split("@")[0] ||
        "Personal Account";

    localStorage.setItem(
        "fintrack-profile",
        JSON.stringify({
            name: profileName,
            email: user.email || ""
        })
    );

    loadProfile();

    // Load dashboard only once for the current login.
    if (activeUserId !== user.id) {
        activeUserId = user.id;
        dashboardLoadPromise = null;
    }

    if (!dashboardLoadPromise) {
        dashboardLoadPromise = initialize().catch(error => {
            dashboardLoadPromise = null;
            throw error;
        });
    }

    await dashboardLoadPromise;
}

function addLogoutButton() {
    if ($("logout-btn")) return;

    const footer = document.querySelector(".sidebar-footer");
    if (!footer) return;

    const button = document.createElement("button");

    button.id = "logout-btn";
    button.type = "button";
    button.textContent = "Logout";
    button.className = "btn-danger";

    button.style.marginTop = "12px";
    button.style.width = "100%";

    footer.appendChild(button);

    button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "Logging out...";

        try {
            const { error } =
                await window.supabaseClient.auth.signOut();

            if (error) throw error;

            notify("Logged out successfully!");

        } catch (error) {
            notify("Logout failed: " + error.message);

            button.disabled = false;
            button.textContent = "Logout";
        }
    });
}

/* LOGIN / SIGNUP */

authToggle.addEventListener("click", updateAuthMode);

authForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = authEmail.value.trim();
    const password = authPassword.value;
    const name = authName.value.trim();

    authSubmit.disabled = true;
    authSubmit.textContent = "Please wait...";

    try {
        if (isSignupMode) {
            const { data, error } =
                await window.supabaseClient.auth.signUp({
                    email,
                    password,
                    options: {
                        data: {
                            full_name: name
                        }
                    }
                });

            if (error) throw error;

            if (data.session) {
                await showDashboard(data.session);
                notify("Account created successfully!");
            } else {
                showAuthMessage(
                    "Account created! Verify your email, then log in.",
                    true
                );
            }

        } else {
            const { data, error } =
                await window.supabaseClient.auth.signInWithPassword({
                    email,
                    password
                });

            if (error) throw error;

            await showDashboard(data.session);

            notify("Login successful!");
        }

    } catch (error) {
        showAuthMessage(error.message);
    } finally {
        authSubmit.disabled = false;

        authSubmit.textContent = isSignupMode
            ? "Create Account"
            : "Login";
    }
});

/* RESTORE SESSION */

async function checkAuthSession() {
    try {
        const { data, error } =
            await window.supabaseClient.auth.getSession();

        if (error) throw error;

        if (data.session) {
            await showDashboard(data.session);
            addLogoutButton();
        } else {
            currentSession = null;
            activeUserId = null;
            showLoginScreen();
        }

    } catch (error) {
        console.error("Session error:", error);
        showLoginScreen();
        showAuthMessage(error.message);
    }
}

/* AUTH STATE LISTENER */

window.supabaseClient.auth.onAuthStateChange(
    (event, session) => {

        currentSession = session;

        if (event === "SIGNED_OUT") {
            activeUserId = null;
            dashboardLoadPromise = null;

            transactions = [];
            dashboard = {};

            showLoginScreen();

            authForm.reset();
            showAuthMessage(
                "You have been logged out.",
                true
            );
        }

        if (
            event === "SIGNED_IN" ||
            event === "TOKEN_REFRESHED" ||
            event === "INITIAL_SESSION"
        ) {
            if (session) {
                setTimeout(() => {
                    showDashboard(session).catch(error => {
                        console.error(
                            "Dashboard loading error:",
                            error
                        );
                        notify(
                            "Dashboard error: " + error.message
                        );
                    });

                    addLogoutButton();
                }, 0);
            }
        }
    }
);

/* START AUTHENTICATION */

showLoginScreen();
addLogoutButton();
checkAuthSession();



