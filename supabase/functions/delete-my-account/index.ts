import { createClient } from "npm:@supabase/supabase-js@2";
const supabaseUrl = Deno.env.get("SUPABASE_URL");
const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
Deno.serve(async (req)=>{
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS"
  };
  const respond = (body, status = 200)=>new Response(JSON.stringify(body), {
      status,
      headers
    });
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers
    });
  }
  if (req.method !== "POST") {
    return respond({
      error: "Method not allowed"
    }, 405);
  }
  try {
    const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) {
      return respond({
        error: "Unauthorized"
      }, 401);
    }
    // Verify the authenticated user.
    const authClient = createClient(supabaseUrl, anonKey);
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) {
      return respond({
        error: "Unauthorized"
      }, 401);
    }
    // Check account eligibility using the service role.
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile, error: profileError } = await adminClient.from("profiles").select("role, deletion_started_at").eq("id", user.id).single();
    if (profileError || !profile) {
      return respond({
        error: "Profile not found"
      }, 404);
    }
    // Administrator accounts require separate handling.
    if (profile.role !== "user") {
      return respond({
        error: "Administrator accounts cannot be deleted here"
      }, 403);
    }
    // Prevent new deletion requests for accounts already being deleted.
    if (profile.deletion_started_at !== null) {
      return respond({
        error: "Account deletion is already in progress. Please contact support.",
        code: "DELETION_PENDING"
      }, 409);
    }
    // Require password confirmation before account deletion.
    const body = await req.json().catch(()=>({}));
    const password = body.password;
    if (typeof password !== "string" || !password) {
      return respond({
        error: "Password is required"
      }, 400);
    }
    if (!user.email) {
      return respond({
        error: "Account email unavailable"
      }, 400);
    }
    // Atomically reserve a password verification attempt.
    const { data: allowed, error: limitError } = await adminClient.rpc("reserve_account_deletion_attempt", {
      target_user_id: user.id
    });
    if (limitError) {
      console.error("Rate limit check failed:", limitError);
      return respond({
        error: "Unable to verify deletion request"
      }, 500);
    }
    if (allowed !== true) {
      return respond({
        error: "Too many attempts. Please try again in 15 minutes.",
        code: "RATE_LIMITED"
      }, 429);
    }
    // Verify credentials without changing the user's session.
    const passwordClient = createClient(supabaseUrl, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
    const { data: verified, error: passwordError } = await passwordClient.auth.signInWithPassword({
      email: user.email,
      password
    });
    if (passwordError || verified.user?.id !== user.id) {
      return respond({
        error: "Incorrect password"
      }, 403);
    }
    // Delete the authenticated user's collection.
    // The database function marks the account as pending deletion.
    const { error: collectionError } = await adminClient.rpc("delete_user_collection", {
      target_user_id: user.id
    });
    if (collectionError) {
      console.error("Collection deletion failed:", collectionError);
      return respond({
        error: "Failed to delete account data"
      }, 500);
    }
    // Delete the authenticated user's Supabase Auth account.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
    if (deleteError) {
      console.error("Auth deletion failed:", deleteError);
      return respond({
        error: "Account deletion incomplete. Please contact support."
      }, 500);
    }
    return respond({
      success: true
    });
  } catch (error) {
    console.error("Account verification failed:", error);
    return respond({
      error: "Internal server error"
    }, 500);
  }
});
