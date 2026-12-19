let warned = false;

// The Supabase client throws on a badly formed URL. The proxy runs before every
// page, so that would take the whole site down. Treat it as not configured.
export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url && !key) return null;
  const valid = !!url && /^https?:\/\//i.test(url) && URL.canParse(url);
  if (valid && key) return { url, key };
  if (!warned) {
    warned = true;
    console.error(
      valid
        ? "Supabase is off: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing."
        : "Supabase is off: NEXT_PUBLIC_SUPABASE_URL must be a full address such as https://your-project.supabase.co, without quotes.",
    );
  }
  return null;
}
