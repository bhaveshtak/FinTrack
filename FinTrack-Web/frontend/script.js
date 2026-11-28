const API = "/api";

let transactions = [];
let dashboard = {};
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
    const toast = $("toast");
    if (!toast) {
        console.log("[FinTrack]", message);
        return;
    }
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2500);
}

const showToast = notify;

/* SUPABASE CLIENT CHECK */

function getSupabase() {
    if (!window.supabaseClient) {
        throw new Error("Supabase client not loaded. Check supabase.js / index.html script order.");
    }
    return window.supabaseClient;
}

/* SUPABASE DATABASE API */

function getCurrentMonth() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function getCurrentMonthCandidates() {
    const monthKey = getCurrentMonth();
    return [monthKey, `${monthKey}-01`];
}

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

        if (!Number
