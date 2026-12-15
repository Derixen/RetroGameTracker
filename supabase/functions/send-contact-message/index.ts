import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
const allowedOrigins = [
  "https://retrotrack.games",
  "https://www.retrotrack.games",
];
const allowedTypes = ["general", "feedback", "bug"];
function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin":
      origin && allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}
function jsonResponse(data, status, headers) {
  return Response.json(data, {
    status,
    headers,
  });
}
async function checkRateLimit(visitorIp) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const hashSecret = Deno.env.get("CONTACT_HASH_SECRET");
  if (!supabaseUrl || !serviceRoleKey || !hashSecret) {
    throw new Error("Rate-limit configuration missing");
  }
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(hashSecret),
    {
      name: "HMAC",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    encoder.encode(visitorIp),
  );
  const visitorHash = Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const response = await fetch(
    `${supabaseUrl}/rest/v1/rpc/check_contact_rate_limit`,
    {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_visitor_hash: visitorHash,
      }),
    },
  );
  if (!response.ok) {
    throw new Error("Rate-limit database check failed");
  }
  const allowed = await response.json();
  if (typeof allowed !== "boolean") {
    throw new Error("Invalid rate-limit response");
  }
  return allowed;
}
serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);
  if (!origin || !allowedOrigins.includes(origin)) {
    return jsonResponse(
      {
        error: "Forbidden",
      },
      403,
      headers,
    );
  }
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers,
    });
  }
  if (req.method !== "POST") {
    return jsonResponse(
      {
        error: "Method not allowed",
      },
      405,
      headers,
    );
  }
  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
    const notificationEmail = Deno.env.get("CONTACT_NOTIFICATION_EMAIL");
    if (!resendApiKey || !turnstileSecret || !notificationEmail) {
      console.error("Missing contact function secrets");
      return jsonResponse(
        {
          error: "Service unavailable",
        },
        503,
        headers,
      );
    }
    const contentLength = Number(req.headers.get("content-length") || 0);
    if (contentLength > 12000) {
      return jsonResponse(
        {
          error: "Request too large",
        },
        413,
        headers,
      );
    }
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > 12000) {
      return jsonResponse(
        {
          error: "Request too large",
        },
        413,
        headers,
      );
    }
    let data;
    try {
      data = JSON.parse(rawBody);
    } catch {
      return jsonResponse(
        {
          error: "Invalid JSON",
        },
        400,
        headers,
      );
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return jsonResponse(
        {
          error: "Invalid form data",
        },
        400,
        headers,
      );
    }
    const { name, email, subject, message, type, turnstileToken } = data;
    if (
      typeof email !== "string" ||
      typeof subject !== "string" ||
      typeof message !== "string" ||
      typeof type !== "string" ||
      typeof turnstileToken !== "string" ||
      !allowedTypes.includes(type) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      !subject.trim() ||
      subject.length > 150 ||
      message.trim().length < 10 ||
      message.length > 5000 ||
      !turnstileToken ||
      turnstileToken.length > 2048 ||
      (name != null && (typeof name !== "string" || name.length > 100))
    ) {
      return jsonResponse(
        {
          error: "Invalid form data",
        },
        400,
        headers,
      );
    }
    // Verify Cloudflare Turnstile on the server.
    const verificationResponse = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: turnstileToken,
        }),
      },
    );
    if (!verificationResponse.ok) {
      return jsonResponse(
        {
          error: "Verification unavailable",
        },
        503,
        headers,
      );
    }
    const verification = await verificationResponse.json();
    if (
      verification.success !== true ||
      verification.action !== "contact_form" ||
      !allowedOrigins.some(
        (allowed) => new URL(allowed).hostname === verification.hostname,
      )
    ) {
      return jsonResponse(
        {
          error: "CAPTCHA verification failed",
        },
        403,
        headers,
      );
    }
    // Prefer the platform-provided Cloudflare visitor IP.
    // This header must be trusted only when set by the hosting
    // infrastructure rather than supplied by the client.
    const visitorIp = req.headers.get("cf-connecting-ip")?.trim();
    if (
      !visitorIp ||
      visitorIp.length > 45 ||
      !/^[0-9a-fA-F:.]+$/.test(visitorIp)
    ) {
      return jsonResponse(
        {
          error: "Unable to verify visitor",
        },
        403,
        headers,
      );
    }
    const allowed = await checkRateLimit(visitorIp);
    if (!allowed) {
      return jsonResponse(
        {
          error: "Too many requests. Try again later.",
        },
        429,
        headers,
      );
    }
    const emailText = [
      "New RetroTrack Games contact message",
      "",
      `Type: ${type}`,
      `Name: ${name?.trim() || "Not provided"}`,
      `Email: ${email.trim()}`,
      `Subject: ${subject.trim()}`,
      "",
      "Message:",
      message.trim(),
    ].join("\n");
    const resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "RetroTrack Support <info@retrotrack.games>",
        to: [notificationEmail],
        reply_to: email.trim(),
        subject: `[RetroTrack ${type}] ${subject.trim()}`,
        text: emailText,
      }),
    });
    if (!resendResponse.ok) {
      console.error("Resend delivery failed:", resendResponse.status);
      return jsonResponse(
        {
          error: "Email delivery failed",
        },
        502,
        headers,
      );
    }
    return jsonResponse(
      {
        success: true,
      },
      200,
      headers,
    );
  } catch (error) {
    console.error("Contact function error:", error);
    return jsonResponse(
      {
        error: "Internal server error",
      },
      500,
      headers,
    );
  }
});
