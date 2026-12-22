
cexport default async function handler(req) {
  const headers = { "Content-Type": "application/json" };

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers,
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "GEMINI_API_KEY is not configured in Netlify" }),
      { status: 500, headers }
    );
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers,
    });
  }

  const message = String(body?.message || "").trim();
  if (!message) {
    return new Response(JSON.stringify({ error: "Message is required" }), {
      status: 400,
      headers,
    });
  }

  const model = String(body?.model || "gemini-3.5-flash-lite").trim();
  const history = Array.isArray(body?.history) ? body.history.slice(-8) : [];
  const context = body?.context && typeof body.context === "object" ? body.context : {};

  const contents = history
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content.trim() }],
    }));

  contents.push({
    role: "user",
    parts: [{ text: message }],
  });

  const systemInstruction = [
    "You are DailyTrack Pro's concise, helpful assistant.",
    "Answer clearly and naturally in the user's language.",
    Object.keys(context).length
      ? `Tracker context JSON: ${JSON.stringify(context)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
      }),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return new Response(
        JSON.stringify({
          error: data?.error?.message || "Gemini API request failed",
        }),
        { status: upstream.status, headers }
      );
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || "")
        .join("")
        .trim() || "Empty reply from Gemini.";

    return new Response(JSON.stringify({ reply }), { status: 200, headers });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err?.message || "Failed to reach Gemini API" }),
      { status: 502, headers }
    );
  }
}
