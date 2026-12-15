import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// Determine the current environment.
const hostname = window.location.hostname;

const isLocal = hostname === "localhost" || hostname === "127.0.0.1";

const isProduction = hostname === "retrotrack.games";

// Prevent accidental connections from unknown environments.
if (!isLocal && !isProduction) {
  throw new Error(`Unsupported hostname: ${hostname}`);
}

// Supabase environment configuration.
export const supabaseUrl = isLocal
  ? "http://127.0.0.1:54321"
  : "https://ybkwqmefcwupavhlsxyb.supabase.co";

const supabaseKey = isLocal
  ? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH"
  : "sb_publishable_WaK9h8afgJNxAE4VtBuGxA_5yBKj41U";

// Display the active environment during development.
if (isLocal) {
  console.info("[Supabase] Local development environment");
}

// Initialize the Supabase client.
export const supabase = createClient(supabaseUrl, supabaseKey);
