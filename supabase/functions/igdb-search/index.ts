import { createClient } from "npm:@supabase/supabase-js@2";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
// Twitch access token cache (per Edge Function instance)
let cachedToken = null;
let tokenExpiresAt = 0;
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: corsHeaders
    });
  }
  const respond = (data, status = 200)=>new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  if (req.method !== "POST") {
    return respond({
      error: "Method not allowed"
    }, 405);
  }
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return respond({
        error: "Unauthorized"
      }, 401);
    }
    const supabase = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_ANON_KEY"));
    const token = authHeader.slice(7).trim();
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) {
      return respond({
        error: "Unauthorized"
      }, 401);
    }
    // Check IGDB rate limit (30 requests per minute per user)
    const adminClient = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const { data: allowed, error: rateLimitError } = await adminClient.rpc("check_igdb_rate_limit", {
      p_user_id: user.id
    });
    if (rateLimitError) {
      console.error("IGDB rate limit error:", rateLimitError);
      return respond({
        error: "Rate limit check failed."
      }, 500);
    }
    if (!allowed) {
      return respond({
        error: "Too many requests. Please try again in a minute."
      }, 429);
    }
    const clientId = Deno.env.get("IGDB_CLIENT_ID");
    const clientSecret = Deno.env.get("IGDB_CLIENT_SECRET");
    if (!clientId || !clientSecret) {
      throw new Error("IGDB credentials are missing.");
    }
    const { query, platformId } = await req.json();
    if (typeof query !== "string" || query.trim().length < 2) {
      return respond({
        error: "Enter at least 2 characters."
      }, 400);
    }
    if (typeof query === "string" && query.length > 100) {
      return respond({
        error: "Search query is too long."
      }, 400);
    }
    // Reuse the cached Twitch token when available
    if (!cachedToken || Date.now() >= tokenExpiresAt) {
      const tokenUrl = new URL("https://id.twitch.tv/oauth2/token");
      tokenUrl.searchParams.set("client_id", clientId);
      tokenUrl.searchParams.set("client_secret", clientSecret);
      tokenUrl.searchParams.set("grant_type", "client_credentials");
      const tokenResponse = await fetch(tokenUrl, {
        method: "POST"
      });
      if (!tokenResponse.ok) {
        throw new Error("Twitch authentication failed.");
      }
      const { access_token, expires_in } = await tokenResponse.json();
      cachedToken = access_token;
      // Refresh 5 minutes before expiration
      tokenExpiresAt = Date.now() + Math.max(0, expires_in - 300) * 1000;
    }
    const access_token = cachedToken;
    // Escape user input for IGDB's query language
    const safeQuery = query.trim().replace(/["\\;]/g, " ");
    const platformFilter = Number.isInteger(platformId) && platformId > 0 ? `where platforms = (${platformId});` : "";
    const igdbResponse = await fetch("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": clientId,
        Authorization: `Bearer ${access_token}`,
        "Content-Type": "text/plain"
      },
      body: `search "${safeQuery}";fields name,summary,first_release_date,cover.image_id,platforms.name,genres.name,involved_companies.company.name,involved_companies.developer,collection.name,franchises.name;${platformFilter}limit 20;`
    });
    if (!igdbResponse.ok) {
      throw new Error(`IGDB search failed: ${igdbResponse.status}`);
    }
    const games = await igdbResponse.json();
    const results = games.map((game)=>({
        id: game.id,
        title: game.name,
        collection: game.collection?.name ?? null,
        franchises: game.franchises?.map((f)=>f.name) ?? [],
        description: game.summary ?? null,
        year: game.first_release_date ? new Date(game.first_release_date * 1000).getUTCFullYear() : null,
        cover_url: game.cover?.image_id ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${game.cover.image_id}.jpg` : null,
        platforms: game.platforms?.map((p)=>p.name) ?? [],
        genres: game.genres?.map((g)=>g.name) ?? [],
        developers: game.involved_companies?.filter((c)=>c.developer).map((c)=>c.company?.name).filter(Boolean) ?? []
      }));
    return respond({
      results
    });
  } catch (error) {
    console.error("IGDB search error:", error);
    return respond({
      error: "Game search failed."
    }, 500);
  }
});
