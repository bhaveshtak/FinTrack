const API = "/api";

let transactions = [];
let dashboard = {};
let currentUser = null;
let toastTimer;
let isSignUpMode = false;

const $ = id => document.getElementById(id);

function on(id, event, handler) {
    const el = $(id);
    if (el) el.addEventListener(event, handler);
}

const money = value => "₹" + Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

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

/* NOTIFICATION */

function notify(message) {
    let toast = $("toast");
    if (!toast) {
        toast = document.createElement("div");
        toast.id = "toast";
        toast.className = "toast";
        toast.style.cssText = "position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#111827;color:#fff;padding:10px 18px;border-radius:10px;font-size:14px;z-index:99999;box-shadow:0 8px 24px rgba(0,0,0,0.25);transition:opacity 0.2s;";
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("show");
    toast.style.opacity = "1";
    toast.style.display = "block";

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
        toast.style.opacity = "0";
        toast.style.display = "none";
    }, 2800);
}

const showToast = notify;

/* SUPABASE CLIENT */

function getSupabase() {
    if (window.supabaseClient) return window.supabaseClient;
    if (typeof supabaseClient !== "undefined" && supabaseClient) return supabaseClient;
    if (window.supabase && typeof window.supabase.auth === "object") return window.supabase;
    throw new Error("Supabase config load nahi hua. Check supabase-config.js");
}

/* DATE HELPERS */

function getCurrentMonth() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getCurrentMonthCandidates() {
    const monthKey = getCurrentMonth();
    return [monthKey, `${monthKey}-01`];
}

/* SUPABASE DATABASE API */

async function getLoggedInUser() {
    const sb = getSupabase();
    const { data, error } = await sb.auth.getSession();

    if (error) throw error;
    if (!data.session) throw new Error("Please login first.");

    return data.session.user;
}

function normalizeTransaction(row) {
    return {
        id: row.id,
        description: row.description || "",
        title: row.description || "",
        type: String(row.type || "").toLowerCase() === "income" ? "Income" : "Expense",
        category: row.category || "General",
        amount: Number(row.amount),
        date: row.transaction_date || row.date || "",
        notes: ""
    };
}

async function api(url, options = {}) {
    const sb = getSupabase();
    const user = await getLoggedInUser();
    const method = (options.method || "GET").toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};

    // GET TRANSACTIONS
    if (url === "/transactions" && method === "GET") {
        const { data, error } = await sb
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
        const { data: rows, error } = await sb
            .from("transactions")
            .select("type, amount")
            .eq("user_id", user.id);

        if (error) throw error;

        const monthCandidates = getCurrentMonthCandidates();

        const { data: budgetRows, error: budgetError } = await sb
            .from("budgets")
            .select("amount, month")
            .eq("user_id", user.id)
            .in("month", monthCandidates)
            .order("created_at", { ascending: false })
            .limit(1);

        if (budgetError) throw budgetError;

        const budgetRow = budgetRows?.[0] || null;

        let totalIncome = 0;
        let totalExpense = 0;

        (rows || []).forEach(row => {
            if (String(row.type || "").toLowerCase() === "income") {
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
            savingsRate: totalIncome > 0 ? (balance / totalIncome) * 100 : 0,
            monthlyBudget: Number(budgetRow?.amount || 0)
        };
    }

    // ADD TRANSACTION
    if (url === "/transactions" && method === "POST") {
        const transaction = {
            user_id: user.id,
            description: String(body.description ?? body.title ?? "").trim(),
            type: String(body.type).toLowerCase() === "income" ? "Income" : "Expense",
            category: String(body.category ?? "").trim(),
            amount: Number(body.amount),
            transaction_date: body.date
        };

        if (
            !transaction.category ||
            !Number.isFinite(transaction.amount) ||
            transaction.amount <= 0 ||
            !transaction.transaction_date
        ) {
            throw new Error("Invalid transaction details.");
        }

        const { data, error } = await sb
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
            description: String(body.description ?? body.title ?? "").trim(),
            type: String(body.type).toLowerCase() === "income" ? "Income" : "Expense",
            category: String(body.category ?? "").trim(),
            amount: Number(body.amount),
            transaction_date: body.date
        };

        if (
            !updates.category ||
            !Number.isFinite(updates.amount) ||
            updates.amount <= 0 ||
            !updates.transaction_date
        ) {
            throw new Error("Invalid transaction details.");
        }

        const { data, error } = await sb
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

        const { error } = await sb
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

        const monthCandidates = getCurrentMonthCandidates();

        const { data: existingRows, error: lookupError } = await sb
            .from("budgets")
            .select("id")
            .eq("user_id", user.id)
            .in("month", monthCandidates)
            .order("created_at", { ascending: false })
            .limit(1);

        if (lookupError) throw lookupError;

        if (existingRows && existingRows.length > 0) {
            const { error } = await sb
                .from("budgets")
                .update({ amount })
                .eq("id", existingRows[0].id)
                .eq("user_id", user.id);

            if (error) throw error;
        } else {
            const { error } = await sb
                .from("budgets")
                .insert({
                    user_id: user.id,
                    month: getCurrentMonth(),
                    amount
                });

            if (error) throw error;
        }

        return { success: true };
    }

    // MONTHLY REPORT
    if (url === "/reports/monthly" && method === "POST") {
        const year = Number(body.year);
        const month = Number(body.month);

        if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
            throw new Error("Invalid month or year.");
        }

        const monthKey = `${year}-${String(month).padStart(2, "0")}`;

        const { data, error } = await sb
            .from("transactions")
            .select("type, amount, transaction_date, date")
            .eq("user_id", user.id);

        if (error) throw error;

        const rows = (data || []).filter(t =>
            String(t.transaction_date || t.date || "").startsWith(monthKey)
        );

        const totalIncome = rows
            .filter(t => String(t.type || "").toLowerCase() === "income")
            .reduce((sum, t) => sum + Number(t.amount), 0);

        const totalExpense = rows
            .filter(t => String(t.type || "").toLowerCase() === "expense")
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

        if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
            throw new Error("Invalid month or year.");
        }

        const monthKey = `${year}-${String(month).padStart(2, "0")}`;

        const { data, error } = await sb
            .from("transactions")
            .select("type, category, amount, transaction_date, date")
            .eq("user_id", user.id);

        if (error) throw error;

        const totals = {};

        (data || [])
            .filter(row =>
                String(row.type || "").toLowerCase() === "expense" &&
                String(row.transaction_date || row.date || "").startsWith(monthKey)
            )
            .forEach(row => {
                totals[row.category] = (totals[row.category] || 0) + Number(row.amount);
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

/* PAGE NAVIGATION */

function showPage(page) {
    if (!page) return;

    const target = $(page + "-page");
    if (!target) {
        notify(`Error: "${page}-page" section index.html me missing hai!`);
        return;
    }

    document.querySelectorAll(".page").forEach(section => {
        section.classList.add("hidden");
        section.style.setProperty("display", "none", "important");
    });

    target.classList.remove("hidden");
    target.style.setProperty("display", "block", "important");

    document.querySelectorAll(".nav-item, [data-page]").forEach(button => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    if ($("page-title")) {
        $("page-title").textContent = page.charAt(0).toUpperCase() + page.slice(1);
    }

    if (page === "transactions") renderTransactions();
    if (page === "budget") renderBudget();
    if (page === "reports") generateReport();
}

function populateCategoryFilter() {
    const filter = $("filter-category");
    if (!filter) return;

    const currentValue = filter.value || "all";
    const categories = [...new Set(
        transactions.map(t => t.category).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b));

    filter.innerHTML =
        '<option value="all">All Categories</option>' +
        categories.map(category =>
            `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`
        ).join("");

    filter.value = (currentValue === "all" || categories.includes(currentValue))
        ? currentValue
        : "all";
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
    renderMonthlyInsights();
    renderSavingsGoal();
}

/* DASHBOARD */

function renderDashboard() {
    if ($("total-income")) $("total-income").textContent = money(dashboard.totalIncome);
    if ($("total-expense")) $("total-expense").textContent = money(dashboard.totalExpense);
    if ($("balance")) $("balance").textContent = money(dashboard.balance);
    if ($("savings-rate")) $("savings-rate").textContent = Number(dashboard.savingsRate || 0).toFixed(1) + "%";

    const recentList = $("recent-list");
    if (recentList) {
        const recent = transactions.slice(0, 5);
        recentList.innerHTML = recent.length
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
    }

    renderMonthlyChart();
    renderDashboardCategoryChart();
}

function renderMonthlyChart() {
    const chart = $("monthly-chart");
    if (!chart) return;

    const today = new Date();
    const months = [];

    for (let i = 5; i >= 0; i--) {
        const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
        months.push({
            key,
            label: date.toLocaleString("en-IN", { month: "short" }),
            income: 0,
            expense: 0
        });
    }

    transactions.forEach(transaction => {
        const monthData = months.find(item => item.key === String(transaction.date).slice(0, 7));
        if (!monthData) return;

        if (transaction.type === "Income") monthData.income += Number(transaction.amount);
        else if (transaction.type === "Expense") monthData.expense += Number(transaction.amount);
    });

    const maxAmount = Math.max(1, ...months.flatMap(item => [item.income, item.expense]));

    chart.innerHTML = `
        <div class="chart-legend">
            <span><i class="legend-income"></i> Income</span>
            <span><i class="legend-expense"></i> Expenses</span>
        </div>
        <div class="monthly-bars">
            ${months.map(item => {
                const incomeHeight = (item.income / maxAmount) * 100;
                const expenseHeight = (item.expense / maxAmount) * 100;
                return `
                    <div class="monthly-bar-group">
                        <div class="bar-values">
                            <div class="monthly-bar income-bar" style="height:${Math.max(2, incomeHeight)}%" title="Income: ${money(item.income)}"></div>
                            <div class="monthly-bar expense-bar" style="height:${Math.max(2, expenseHeight)}%" title="Expenses: ${money(item.expense)}"></div>
                        </div>
                        <span class="month-label">${item.label}</span>
                    </div>
                `;
            }).join("")}
        </div>
    `;
}

function renderDashboardCategoryChart() {
    const chart = $("dashboard-category-chart");
    if (!chart) return;

    const categoryTotals = {};
    transactions.forEach(transaction => {
        if (transaction.type !== "Expense") return;
        const category = transaction.category || "Other";
        categoryTotals[category] = (categoryTotals[category] || 0) + Number(transaction.amount);
    });

    const categories = Object.entries(categoryTotals)
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);

    if (!categories.length) {
        chart.innerHTML = `<p class="empty">No expense data available yet.</p>`;
        return;
    }

    const total = categories.reduce((sum, item) => sum + item.amount, 0);

    chart.innerHTML = categories.map(item => {
        const percentage = total > 0 ? (item.amount / total) * 100 : 0;
        return `
            <div class="dashboard-category-item">
                <div class="dashboard-category-info">
                    <strong>${escapeHTML(item.category)}</strong>
                    <span>${money(item.amount)}</span>
                </div>
                <div class="dashboard-category-track">
                    <div class="dashboard-category-fill" style="width:${percentage}%"></div>
                </div>
                <small>${percentage.toFixed(1)}% of expenses</small>
            </div>
        `;
    }).join("");
}

/* TRANSACTIONS */

function renderTransactions() {
    const list = $("transaction-list");
    if (!list) return;

    const keyword = ($("search")?.value || "").toLowerCase().trim();
    const typeFilter = $("filter-type")?.value || "all";
    const categoryFilter = $("filter-category")?.value || "all";

    const filtered = transactions.filter(t => {
        const matchesKeyword = !keyword || [t.category, t.description, t.type, t.date]
            .join(" ").toLowerCase().includes(keyword);

        const matchesType =
            typeFilter === "all" ||
            (typeFilter === "1" && t.type === "Income") ||
            (typeFilter === "2" && t.type === "Expense") ||
            typeFilter.toLowerCase() === t.type.toLowerCase();

        const matchesCategory = categoryFilter === "all" || t.category === categoryFilter;
        return matchesKeyword && matchesType && matchesCategory;
    });

    list.innerHTML = filtered.length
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

/* MONTHLY INSIGHTS */

function renderMonthlyInsights() {
    const currentMonth = getCurrentMonth();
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
    const spendingRate = income > 0 ? (expense / income) * 100 : 0;

    if ($("insight-income")) $("insight-income").textContent = money(income);
    if ($("insight-expense")) $("insight-expense").textContent = money(expense);
    if ($("insight-savings")) $("insight-savings").textContent = money(savings);
    if ($("insight-spending-rate")) $("insight-spending-rate").textContent = spendingRate.toFixed(1) + "%";
    if ($("insight-status")) $("insight-status").textContent = savings >= 0 ? "Good Financial Health" : "Spending Exceeds Income";
    if ($("insight-message")) {
        $("insight-message").textContent = savings >= 0
            ? "Great! Your income is higher than your expenses this month."
            : "Your expenses are higher than your income. Try reducing spending.";
    }
}

/* SAVINGS GOAL */

function renderSavingsGoal() {
    const goal = Number(localStorage.getItem("fintrack-savings-goal") || 0);
    const currentMonth = getCurrentMonth();

    let income = 0;
    let expense = 0;

    transactions
        .filter(t => String(t.date || "").startsWith(currentMonth))
        .forEach(t => {
            const amount = Number(t.amount) || 0;
            if (t.type === "Income") income += amount;
            else if (t.type === "Expense") expense += amount;
        });

    const savings = income - expense;
    const remaining = Math.max(0, goal - savings);
    const percentage = goal > 0 ? Math.min(100, Math.max(0, (savings / goal) * 100)) : 0;

    if ($("savings-goal-input")) $("savings-goal-input").value = goal || "";
    if ($("current-savings")) $("current-savings").textContent = money(savings);
    if ($("target-savings")) $("target-savings").textContent = money(goal);
    if ($("remaining-savings")) $("remaining-savings").textContent = money(remaining);
    if ($("savings-goal-percentage")) $("savings-goal-percentage").textContent = `${percentage.toFixed(1)}%`;
    if ($("savings-progress-fill")) $("savings-progress-fill").style.width = `${percentage}%`;

    const message = $("savings-goal-message");
    if (!message) return;

    if (goal <= 0) message.textContent = "Set your monthly savings goal to get started.";
    else if (savings >= goal) message.textContent = "Congratulations! 🎉 You achieved your monthly savings goal!";
    else if (savings <= 0) message.textContent = "Your savings are currently zero or negative. Try reducing expenses.";
    else message.textContent = `${money(remaining)} more needed to reach your savings goal. Keep going!`;
}

/* BUDGET */

function renderBudget() {
    const budget = Number(dashboard.monthlyBudget || 0);
    const currentMonth = getCurrentMonth();

    const spent = transactions
        .filter(t => t.type === "Expense" && String(t.date).slice(0, 7) === currentMonth)
        .reduce((total, t) => total + Number(t.amount), 0);

    const remaining = budget - spent;
    const percentage = budget > 0 ? (spent / budget) * 100 : 0;
    const safePercentage = Math.min(percentage, 100);

    if ($("budget-input")) $("budget-input").value = budget || "";
    if ($("budget-total")) $("budget-total").textContent = money(budget);
    if ($("budget-spent")) $("budget-spent").textContent = money(spent);
    if ($("budget-remaining")) $("budget-remaining").textContent = money(remaining);

    const progressFill = $("budget-progress-fill");
    const percentageText = $("budget-percentage");
    const statusText = $("budget-status");
    if (!progressFill || !percentageText || !statusText) return;

    progressFill.style.width = safePercentage + "%";
    percentageText.textContent = percentage.toFixed(1) + "%";
    progressFill.classList.remove("budget-warning", "budget-danger");

    if (budget <= 0) {
        statusText.textContent = "Please set your monthly budget.";
        progressFill.style.width = "0%";
    } else if (percentage >= 100) {
        progressFill.classList.add("budget-danger");
        statusText.textContent = `Budget exceeded by ${money(spent - budget)}!`;
    } else if (percentage >= 80) {
        progressFill.classList.add("budget-warning");
        statusText.textContent = `Warning! Only ${money(remaining)} remaining.`;
    } else {
        statusText.textContent = `${money(remaining)} remaining this month.`;
    }
}

/* MONTHLY REPORT */

async function generateReport() {
    if (!$("report-month") || !$("report-year")) return;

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
            api("/reports/monthly", { method: "POST", body: requestBody }),
            api("/reports/categories", { method: "POST", body: requestBody })
        ]);

        if ($("report-income")) $("report-income").textContent = money(monthlyData.totalIncome);
        if ($("report-expense")) $("report-expense").textContent = money(monthlyData.totalExpense);
        if ($("report-balance")) $("report-balance").textContent = money(monthlyData.balance);
        if ($("report-count")) $("report-count").textContent = monthlyData.transactionCount || 0;

        renderCategoryReport(categoryData.categories || []);
    } catch (error) {
        notify("Report error: " + error.message);
    }
}

function renderCategoryReport(categories) {
    const chart = $("category-chart");
    const table = $("category-list");
    if (!chart || !table) return;

    if (!categories.length) {
        chart.innerHTML = `<p class="empty">No expenses found for this month.</p>`;
        table.innerHTML = `<tr><td colspan="2" class="empty">No expense data available.</td></tr>`;
        return;
    }

    const sorted = [...categories].sort((a, b) => Number(b.amount) - Number(a.amount));
    const maxAmount = Math.max(...sorted.map(item => Number(item.amount)));

    chart.innerHTML = sorted.map(item => {
        const amount = Number(item.amount);
        const percentage = maxAmount > 0 ? (amount / maxAmount) * 100 : 0;
        return `
            <div class="chart-item">
                <div class="chart-info">
                    <strong>${escapeHTML(item.category)}</strong>
                    <span>${money(amount)}</span>
                </div>
                <div class="chart-track">
                    <div class="chart-bar" style="width:${percentage}%"></div>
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

/* TRANSACTION MODAL (WITH AUTO-FALLBACK) */

function ensureTransactionModal() {
    let modal = $("transaction-modal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "transaction-modal";
    modal.className = "modal";
    modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.65);display:none;align-items:center;justify-content:center;padding:16px;z-index:9999;";
    modal.innerHTML = `
        <div class="modal-card" style="background:var(--surface,#fff);color:var(--text,#0f172a);width:100%;max-width:440px;border-radius:18px;padding:22px;box-shadow:0 20px 45px rgba(0,0,0,0.3);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
                <h2 id="modal-title" style="margin:0;font-size:1.2rem;">Add Transaction</h2>
                <button type="button" id="close-modal" style="background:none;border:none;font-size:1.3rem;cursor:pointer;color:inherit;">✕</button>
            </div>
            <form id="transaction-form" style="display:flex;flex-direction:column;gap:12px;">
                <input type="hidden" id="edit-id">
                <label>Type
                    <select id="type" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;margin-top:4px;">
                        <option value="Income">Income</option>
                        <option value="Expense" selected>Expense</option>
                    </select>
                </label>
                <label>Amount (₹)
                    <input type="number" id="amount" min="0.01" step="0.01" required placeholder="0.00" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;margin-top:4px;">
                </label>
                <label>Category
                    <input type="text" id="category" required placeholder="Food, Salary, Rent, Travel..." style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;margin-top:4px;">
                </label>
                <label>Description
                    <input type="text" id="description" placeholder="Optional note" style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;margin-top:4px;">
                </label>
                <label>Date
                    <input type="date" id="date" required style="width:100%;padding:10px;border-radius:10px;border:1px solid #cbd5e1;margin-top:4px;">
                </label>
                <button type="submit" class="primary-btn" style="padding:12px;border-radius:10px;border:none;background:#4f46e5;color:#fff;font-weight:700;cursor:pointer;">Save Transaction</button>
            </form>
        </div>
    `;
    document.body.appendChild(modal);
    return modal;
}

function openModal(transaction = null) {
    const modal = ensureTransactionModal();

    if ($("transaction-form")) $("transaction-form").reset();
    if ($("edit-id")) $("edit-id").value = transaction ? transaction.id : "";
    if ($("modal-title")) $("modal-title").textContent = transaction ? "Edit Transaction" : "Add Transaction";
    if ($("type")) $("type").value = transaction ? transaction.type : "Expense";
    if ($("amount")) $("amount").value = transaction ? transaction.amount : "";
    if ($("category")) $("category").value = transaction ? transaction.category : "";
    if ($("description")) $("description").value = transaction ? transaction.description : "";
    if ($("date")) $("date").value = transaction ? transaction.date : new Date().toISOString().slice(0, 10);

    modal.classList.remove("hidden");
    modal.style.display = "flex";
    modal.style.opacity = "1";
    modal.style.visibility = "visible";
    modal.style.pointerEvents = "auto";
}

function closeModal() {
    const modal = $("transaction-modal");
    if (modal) {
        modal.classList.add("hidden");
        modal.style.display = "none";
    }
}

/* PROFILE & LOGOUT */

function updateProfileDisplay(user) {
    const fullName = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Personal Account";
    const email = user?.email || "";
    const initials = fullName.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);

    if ($("profile-avatar")) $("profile-avatar").textContent = initials || "FT";
    if ($("sidebar-profile-name")) $("sidebar-profile-name").textContent = fullName;
    if ($("sidebar-profile-email")) $("sidebar-profile-email").textContent = email;
    if ($("profile-name")) $("profile-name").value = fullName;
    if ($("profile-email")) $("profile-email").value = email;
}

function injectLogoutButtons() {
    const profileForm = $("profile-form");
    if (profileForm && !$("profile-logout-btn")) {
        const logoutBtn = document.createElement("button");
        logoutBtn.type = "button";
        logoutBtn.id = "profile-logout-btn";
        logoutBtn.className = "btn-secondary full-width";
        logoutBtn.style.marginTop = "10px";
        logoutBtn.textContent = "🚪 Logout";
        logoutBtn.addEventListener("click", logoutUser);
        profileForm.appendChild(logoutBtn);
    }

    const headerActions = document.querySelector(".header-actions");
    if (headerActions && !$("header-logout-btn")) {
        const logoutBtn = document.createElement("button");
        logoutBtn.type = "button";
        logoutBtn.id = "header-logout-btn";
        logoutBtn.className = "btn-secondary";
        logoutBtn.textContent = "Logout";
        logoutBtn.addEventListener("click", logoutUser);
        headerActions.appendChild(logoutBtn);
    }
}

async function logoutUser() {
    try {
        await getSupabase().auth.signOut();
        const pm = $("profile-modal");
        if (pm) {
            pm.classList.add("hidden");
            pm.style.display = "none";
        }
        handleLoggedOutUser();
        notify("Logged out successfully.");
    } catch (error) {
        notify("Logout error: " + error.message);
    }
}

/* AUTHENTICATION */

function updateAuthUI() {
    if ($("name-field")) $("name-field").classList.toggle("hidden", !isSignUpMode);
    if ($("auth-submit")) $("auth-submit").textContent = isSignUpMode ? "Sign Up" : "Login";
    if ($("auth-subtitle")) {
        $("auth-subtitle").textContent = isSignUpMode
            ? "Create an account to manage your finances"
            : "Login to manage your finances";
    }
    if ($("auth-switch-text")) {
        $("auth-switch-text").textContent = isSignUpMode
            ? "Already have an account?"
            : "Don't have an account?";
    }
    if ($("auth-toggle")) $("auth-toggle").textContent = isSignUpMode ? "Login" : "Sign Up";
    if ($("auth-message")) $("auth-message").textContent = "";
}

async function handleLoggedInUser(user) {
    currentUser = user;
    const authScreen = $("auth-screen");
    if (authScreen) {
        authScreen.classList.add("hidden");
        authScreen.style.display = "none";
        authScreen.style.pointerEvents = "none";
    }

    updateProfileDisplay(user);
    await refreshData();
}

function handleLoggedOutUser() {
    currentUser = null;
    const authScreen = $("auth-screen");
    if (authScreen) {
        authScreen.classList.remove("hidden");
        authScreen.style.display = "flex";
        authScreen.style.pointerEvents = "auto";
    }
    transactions = [];
    dashboard = {};
}

async function saveBudgetHandler(event) {
    if (event) event.preventDefault();
    const budget = Number($("budget-input")?.value);
    if (!Number.isFinite(budget) || budget < 0) {
        notify("Please enter a valid budget amount.");
        return;
    }

    try {
        await api("/budget", { method: "POST", body: JSON.stringify({ budget }) });
        notify("Monthly budget saved!");
        await refreshData();
    } catch (error) {
        notify("Budget error: " + error.message);
    }
}

/* PWA INSTALL */

let deferredInstallPrompt = null;

if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
}

window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if ($("pwa-install-status")) {
        $("pwa-install-status").textContent = "✔ Ready to install! Tap 'Install Mobile App' above.";
    }
});

window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    showToast("FinTrack App installed on your device!");
    if ($("pwa-install-status")) {
        $("pwa-install-status").textContent = "✔ FinTrack is already installed on this device!";
    }
});

async function handleInstallApp() {
    if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice.outcome === "accepted") showToast("Installing FinTrack App...");
        return;
    }

    if (window.matchMedia("(display-mode: standalone)").matches) {
        showToast("FinTrack App is already installed!");
        return;
    }

    const guide = $("install-guide-modal");
    if (guide) {
        guide.classList.remove("hidden");
        guide.style.display = "flex";
    } else {
        showToast("Open browser menu (⋮) → 'Install app' / 'Add to Home screen'");
    }
}

/* GLOBAL DELEGATED CLICK & SUBMIT HANDLERS */

document.addEventListener("click", async event => {
    // 1. Open Add Transaction Modal
    if (event.target.closest("#open-add, [data-open-modal]")) {
        event.preventDefault();
        openModal();
        return;
    }

    // 2. Close Transaction Modal
    if (event.target.closest("#close-modal") || event.target === $("transaction-modal")) {
        closeModal();
        return;
    }

    // 3. Page Navigation Tabs
    const navBtn = event.target.closest(".nav-item, [data-page], [data-goto]");
    if (navBtn) {
        const targetPage = navBtn.dataset.page || navBtn.dataset.goto;
        if (targetPage) {
            event.preventDefault();
            showPage(targetPage);
            return;
        }
    }

    // 4. Open / Close Profile Modal
    if (event.target.closest("#open-profile")) {
        updateProfileDisplay(currentUser);
        const pm = $("profile-modal");
        if (pm) {
            pm.classList.remove("hidden");
            pm.style.display = "flex";
            pm.style.opacity = "1";
            pm.style.visibility = "visible";
        }
        return;
    }

    if (event.target.closest("#close-profile") || event.target === $("profile-modal")) {
        const pm = $("profile-modal");
        if (pm) {
            pm.classList.add("hidden");
            pm.style.display = "none";
        }
        return;
    }

    // 5. Close Install Guide Modal
    if (event.target.closest("#close-install-guide, #ok-install-guide") || event.target === $("install-guide-modal")) {
        const gm = $("install-guide-modal");
        if (gm) {
            gm.classList.add("hidden");
            gm.style.display = "none";
        }
        return;
    }

    // 6. Install PWA Buttons
    if (event.target.closest("#install-pwa-btn, #install-pwa-btn-2, #auth-install-btn, #topbar-install-btn")) {
        handleInstallApp();
        return;
    }

    // 7. Download Exe Buttons
    if (event.target.closest("#download-exe-btn, #download-exe-btn-2")) {
        showToast("Downloading FinTrack-Windows.zip...");
        return;
    }

    // 8. Edit / Delete Transaction
    const editBtn = event.target.closest("[data-edit]");
    if (editBtn) {
        const transaction = transactions.find(t => String(t.id) === String(editBtn.dataset.edit));
        if (transaction) openModal(transaction);
        return;
    }

    const deleteBtn = event.target.closest("[data-delete]");
    if (deleteBtn) {
        if (!confirm("Delete this transaction?")) return;
        try {
            await api(`/transactions/${encodeURIComponent(deleteBtn.dataset.delete)}`, { method: "DELETE" });
            notify("Transaction deleted!");
            await refreshData();
        } catch (error) {
            notify("Delete error: " + error.message);
        }
        return;
    }

    // 9. Save Budget Button
    if (event.target.closest("#save-budget")) {
        await saveBudgetHandler(event);
        return;
    }

    // 10. Save Savings Goal
    if (event.target.closest("#save-savings-goal")) {
        const goal = Number($("savings-goal-input")?.value);
        if (!Number.isFinite(goal) || goal < 0) {
            notify("Please enter a valid savings goal.");
            return;
        }
        localStorage.setItem("fintrack-savings-goal", String(goal));
        renderSavingsGoal();
        notify("Savings goal updated!");
        return;
    }

    // 11. Generate Report
    if (event.target.closest("#generate-report")) {
        await generateReport();
        return;
    }

    // 12. Reset Filters
    if (event.target.closest("#reset-filters")) {
        if ($("search")) $("search").value = "";
        if ($("filter-type")) $("filter-type").value = "all";
        if ($("filter-category")) $("filter-category").value = "all";
        renderTransactions();
        return;
    }

    // 13. Theme Toggle
    if (event.target.closest("#theme-toggle")) {
        const isDark = document.body.classList.toggle("dark");
        localStorage.setItem("fintrack-theme", isDark ? "dark" : "light");
        if ($("theme-toggle")) {
            $("theme-toggle").textContent = isDark ? "☀️ Light Mode" : "🌙 Dark Mode";
        }
        return;
    }

    // 14. Export CSV
    if (event.target.closest("#export-csv")) {
        if (!transactions.length) {
            notify("No transactions to export.");
            return;
        }
        const headers = ["Date", "Type", "Category", "Description", "Amount"];
        const rows = transactions.map(t => [
            t.date,
            t.type,
            `"${String(t.category || "").replace(/"/g, '""')}"`,
            `"${String(t.description || "").replace(/"/g, '""')}"`,
            t.amount
        ]);
        const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
        link.download = `FinTrack-${getCurrentMonth()}.csv`;
        link.click();
        notify("CSV exported!");
        return;
    }

    // 15. Auth Toggle (Login <-> Sign Up)
    if (event.target.closest("#auth-toggle")) {
        isSignUpMode = !isSignUpMode;
        updateAuthUI();
    }
});

/* GLOBAL DELEGATED FORM SUBMISSIONS */

document.addEventListener("submit", async event => {
    // 1. Add / Update Transaction Form
    if (event.target.id === "transaction-form") {
        event.preventDefault();
        const id = ($("edit-id")?.value || "").trim();
        const payload = {
            type: $("type")?.value || "Expense",
            amount: Number($("amount")?.value),
            category: ($("category")?.value || "").trim(),
            description: ($("description")?.value || "").trim(),
            date: $("date")?.value || ""
        };

        if (!payload.category || !Number.isFinite(payload.amount) || payload.amount <= 0 || !payload.date) {
            notify("Please enter valid transaction details.");
            return;
        }

        try {
            if (id) {
                await api(`/transactions/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(payload) });
                notify("Transaction updated!");
            } else {
                await api("/transactions", { method: "POST", body: JSON.stringify(payload) });
                notify("Transaction added!");
            }
            closeModal();
            await refreshData();
        } catch (error) {
            notify("Error: " + error.message);
        }
        return;
    }

    // 2. Budget Form
    if (event.target.id === "budget-form") {
        await saveBudgetHandler(event);
        return;
    }

    // 3. Profile Form
    if (event.target.id === "profile-form") {
        event.preventDefault();
        const fullName = ($("profile-name")?.value || "").trim();
        const email = ($("profile-email")?.value || "").trim();
        try {
            const sb = getSupabase();
            const payload = { data: { full_name: fullName } };
            if (email && currentUser && email !== currentUser.email) {
                payload.email = email;
            }
            const { data, error } = await sb.auth.updateUser(payload);
            if (error) throw error;
            if (data?.user) {
                currentUser = data.user;
                updateProfileDisplay(currentUser);
            }
            const pm = $("profile-modal");
            if (pm) {
                pm.classList.add("hidden");
                pm.style.display = "none";
            }
            notify("Profile updated!");
        } catch (error) {
            notify("Profile error: " + error.message);
        }
        return;
    }

    // 4. Auth Form (Login / Sign Up)
    if (event.target.id === "auth-form") {
        event.preventDefault();
        const email = ($("auth-email")?.value || "").trim();
        const password = $("auth-password")?.value || "";
        const name = ($("auth-name")?.value || "").trim();
        const msg = $("auth-message");
        const submitBtn = $("auth-submit");

        if (msg) msg.textContent = "";
        if (submitBtn) submitBtn.disabled = true;

        try {
            const sb = getSupabase();
            if (isSignUpMode) {
                const { data, error } = await sb.auth.signUp({
                    email,
                    password,
                    options: { data: { full_name: name } }
                });
                if (error) throw error;
                if (data.session) await handleLoggedInUser(data.session.user);
                else if (msg) msg.textContent = "Account created! Email verify karke login karein.";
            } else {
                const { data, error } = await sb.auth.signInWithPassword({ email, password });
                if (error) throw error;
                await handleLoggedInUser(data.user);
            }
        } catch (error) {
            if (msg) msg.textContent = error.message;
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    }
});

/* INITIALIZE APP */

async function initApp() {
    injectLogoutButtons();

    on("search", "input", renderTransactions);
    on("filter-type", "change", renderTransactions);
    on("filter-category", "change", renderTransactions);

    if ($("theme-toggle") && localStorage.getItem("fintrack-theme") === "dark") {
        document.body.classList.add("dark");
        $("theme-toggle").textContent = "☀️ Light Mode";
    }

    const now = new Date();
    if ($("report-month")) $("report-month").value = String(now.getMonth() + 1);
    if ($("report-year")) $("report-year").value = String(now.getFullYear());

    try {
        const sb = getSupabase();
        const { data } = await sb.auth.getSession();
        if (data?.session?.user) {
            await handleLoggedInUser(data.session.user);
        } else {
            handleLoggedOutUser();
        }

        sb.auth.onAuthStateChange((_event, session) => {
            if (session?.user) handleLoggedInUser(session.user).catch(console.error);
            else handleLoggedOutUser();
        });
    } catch (error) {
        console.error(error);
        if ($("auth-message")) $("auth-message").textContent = error.message;
        handleLoggedOutUser();
    }
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
} else {
    initApp();
}
document.getElementById("open-profile-mobile")?.addEventListener("click", () => {
    document.getElementById("open-profile")?.click();
});
