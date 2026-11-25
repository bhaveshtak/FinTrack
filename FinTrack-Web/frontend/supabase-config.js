const SUPABASE_URL = "https://cqmqlwbhwonzogsmnfwo.supabase.co";

const SUPABASE_PUBLISHABLE_KEY ="sb_publishable_8YyWfGtCeRH29gO76nID6w_IQnyIxw8";

if (!window.supabase) {
    throw new Error("Supabase library load nahi hui.");
}

window.supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY
);

console.log("FinTrack Supabase connected!");

