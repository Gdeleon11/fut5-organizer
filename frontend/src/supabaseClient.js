import { createClient } from "@supabase/supabase-js";

export const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "").trim();
export const supabaseAnonKey = String(import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();

export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = hasSupabaseConfig
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

let cachedAuthSettings = null;
let cachedAuthSettingsUrl = null;

/**
 * Checks Supabase Auth public /auth/v1/settings to know which OAuth providers
 * (e.g. Google) are enabled in the current environment, preventing 400
 * "provider is not enabled" errors on Staging or misconfigured projects.
 */
export async function fetchAuthProviderSettings({ force = false } = {}) {
  if (!hasSupabaseConfig || typeof fetch !== "function") {
    return { google: false, email: true };
  }
  const base = String(supabaseUrl).replace(/\/+$/, "");
  if (!force && cachedAuthSettings && cachedAuthSettingsUrl === base) {
    return cachedAuthSettings;
  }
  try {
    const res = await fetch(`${base}/auth/v1/settings`, {
      headers: { apikey: supabaseAnonKey },
    });
    if (!res.ok) return { google: false, email: true };
    const data = await res.json();
    const parsed = {
      google: Boolean(data?.external?.google),
      email: data?.external?.email !== false,
    };
    cachedAuthSettings = parsed;
    cachedAuthSettingsUrl = base;
    return parsed;
  } catch {
    return { google: false, email: true };
  }
}

export function resetAuthProviderSettingsCache() {
  cachedAuthSettings = null;
  cachedAuthSettingsUrl = null;
}
