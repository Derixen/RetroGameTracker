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
    // Verify the caller's identity.
    const authClient = createClient(supabaseUrl, anonKey);
    const { data: { user }, error: authError } = await authClient.auth.getUser(token);
    if (authError || !user) {
      return respond({
        error: "Unauthorized"
      }, 401);
    }
    // Check admin permissions on the server.
    const adminClient = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile, error: profileError } = await adminClient.from("profiles").select("role, deletion_started_at").eq("id", user.id).single();
    if (profileError || profile?.role !== "admin" || profile.deletion_started_at !== null) {
      return respond({
        error: "Forbidden"
      }, 403);
    }
    // Handle administrator role changes
    const body = await req.json().catch(()=>({}));
    if (body.action === "update-role") {
      const targetUserId = body.userId;
      const newRole = body.role;
      if (typeof targetUserId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId) || newRole !== "admin") {
        return respond({
          error: "Invalid request"
        }, 400);
      }
      // Existing administrators are protected.
      const { data: target, error: targetError } = await adminClient.from("profiles").select("role, deletion_started_at").eq("id", targetUserId).single();
      if (targetError || !target) {
        return respond({
          error: "User not found"
        }, 404);
      }
      if (target.role === "admin") {
        return respond({
          error: "Administrator accounts can only be managed in Supabase"
        }, 403);
      }
      if (target.deletion_started_at !== null) {
        return respond({
          error: "This account is pending deletion and cannot be promoted"
        }, 409);
      }
      const { data: updated, error: updateError } = await adminClient.from("profiles").update({
        role: "admin"
      }).eq("id", targetUserId).eq("role", "user").is("deletion_started_at", null).select("id");
      if (updateError) throw updateError;
      if (updated.length !== 1) {
        return respond({
          error: "User could not be promoted"
        }, 409);
      }
      return respond({
        success: true
      });
    }
    // Delete a regular user's account.
    if (body.action === "delete-user") {
      const targetUserId = body.userId;
      if (typeof targetUserId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
        return respond({
          error: "Invalid user ID"
        }, 400);
      }
      if (targetUserId === user.id) {
        return respond({
          error: "Cannot delete your own account"
        }, 403);
      }
      const { data: target, error: targetError } = await adminClient.from("profiles").select("role, deletion_started_at").eq("id", targetUserId).single();
      if (targetError || !target) {
        return respond({
          error: "User not found"
        }, 404);
      }
      if (target.role !== "user") {
        // Pending deletion is allowed here.
        // It means a previous deletion attempt may have failed.
        // The database cleanup function is safe to retry.
        if (target.deletion_started_at !== null) {
          console.log("Retrying account deletion:", targetUserId);
        }
        return respond({
          error: "Administrator accounts can only be managed in Supabase"
        }, 403);
      }
      // Transactionally mark deletion and remove the collection.
      // Safe to retry if a previous Auth deletion failed.
      const { error: collectionError } = await adminClient.rpc("delete_user_collection", {
        target_user_id: targetUserId
      });
      if (collectionError) {
        console.error("Collection deletion failed:", collectionError);
        return respond({
          error: "Failed to delete user collection"
        }, 500);
      }
      // Remove the Supabase Auth account.
      const { error: deleteError } = await adminClient.auth.admin.deleteUser(targetUserId);
      if (deleteError) {
        console.error("Auth deletion failed:", deleteError);
        return respond({
          error: "Account deletion incomplete. Please retry."
        }, 500);
      }
      return respond({
        success: true
      });
    }
    // Retrieve all registered users.
    const users = [];
    let page = 1;
    while(true){
      const { data, error } = await adminClient.auth.admin.listUsers({
        page,
        perPage: 1000
      });
      if (error) throw error;
      users.push(...data.users);
      if (data.users.length < 1000) break;
      page++;
    }
    // Count games belonging to each user.
    const gameCounts = new Map();
    let lastGameId = -1;
    while(true){
      const { data: games, error } = await adminClient.from("games").select("id, user_id").gt("id", lastGameId).order("id", {
        ascending: true
      }).limit(1000);
      if (error) throw error;
      if (!games?.length) break;
      for (const game of games){
        if (game.user_id) {
          gameCounts.set(game.user_id, (gameCounts.get(game.user_id) ?? 0) + 1);
        }
      }
      lastGameId = games[games.length - 1].id;
      if (games.length < 1000) break;
    }
    // Retrieve user roles.
    const roles = new Map();
    const deletionDates = new Map();
    let lastProfileId = "";
    while(true){
      let query = adminClient.from("profiles").select("id,role,deletion_started_at").order("id", {
        ascending: true
      }).limit(1000);
      if (lastProfileId) {
        query = query.gt("id", lastProfileId);
      }
      const { data: profiles, error } = await query;
      if (error) throw error;
      if (!profiles?.length) break;
      for (const p of profiles){
        roles.set(p.id, p.role);
        deletionDates.set(p.id, p.deletion_started_at);
      }
      lastProfileId = profiles[profiles.length - 1].id;
      if (profiles.length < 1000) break;
    }
    // Retrieve login events from the last 30 days.
    const since = new Date();
    since.setUTCDate(since.getUTCDate() - 29);
    since.setUTCHours(0, 0, 0, 0);
    const dailyActivity = new Map();
    let lastActivityId = 0;
    while(true){
      const { data: activity, error } = await adminClient.from("login_activity").select("id, user_id, signed_in_at").gte("signed_in_at", since.toISOString()).gt("id", lastActivityId).order("id", {
        ascending: true
      }).limit(1000);
      if (error) throw error;
      if (!activity?.length) break;
      for (const event of activity){
        const date = event.signed_in_at.slice(0, 10);
        if (!dailyActivity.has(date)) {
          dailyActivity.set(date, {
            signins: 0,
            users: new Set()
          });
        }
        const day = dailyActivity.get(date);
        day.signins++;
        day.users.add(event.user_id);
      }
      lastActivityId = activity[activity.length - 1].id;
      if (activity.length < 1000) break;
    }
    const dailyLogins = Array.from({
      length: 30
    }, (_, index)=>{
      const date = new Date(since);
      date.setUTCDate(date.getUTCDate() + index);
      const key = date.toISOString().slice(0, 10);
      const activity = dailyActivity.get(key);
      return {
        date: key,
        signins: activity?.signins ?? 0,
        unique_users: activity?.users.size ?? 0
      };
    });
    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = new Date();
    weekAgo.setUTCDate(weekAgo.getUTCDate() - 7);
    const registeredUsers = users.map((u)=>({
        id: u.id,
        email: u.email ?? "",
        created_at: u.created_at,
        role: roles.get(u.id) ?? "user",
        deletion_started_at: deletionDates.get(u.id) ?? null,
        games: gameCounts.get(u.id) ?? 0
      }));
    return respond({
      totalUsers: users.length,
      totalGames: Array.from(gameCounts.values()).reduce((sum, count)=>sum + count, 0),
      activeToday: dailyActivity.get(today)?.users.size ?? 0,
      newUsersThisWeek: users.filter((u)=>new Date(u.created_at) >= weekAgo).length,
      dailyLogins,
      users: registeredUsers
    });
  } catch (error) {
    console.error("Admin dashboard error:", error);
    return respond({
      error: "Internal server error"
    }, 500);
  }
});
