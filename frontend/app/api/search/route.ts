import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("query") || "";
  const limit = searchParams.get("limit_per_source") || "10";

  // Backend base (force IPv4 loopback)
  const BACKEND_BASE = "http://127.0.0.1:8000";

  try {
    if (query.trim().length < 3) {
      return NextResponse.json({ query, results: [] });
    }

    const backendUrl =
      `${BACKEND_BASE}/search?query=${encodeURIComponent(query)}` +
      `&limit_per_source=${encodeURIComponent(limit)}`;

    // ✅ Log what Next is actually calling
    console.log("[proxy] ->", backendUrl);

    const r = await fetch(backendUrl, { cache: "no-store" });
    const raw = await r.text();

    if (!r.ok) {
      console.error("[proxy] backend non-OK:", r.status, raw.slice(0, 300));
      return new NextResponse(raw || `Backend error HTTP ${r.status}`, { status: 502 });
    }

    const data = raw ? JSON.parse(raw) : { query, results: [] };
    return NextResponse.json(data);
  } catch (e: any) {
    // ✅ Log the real Node error
    console.error("[proxy] fetch failed:", e?.stack || e?.message || e);
    return new NextResponse(
      e?.message || "fetch failed",
      { status: 500 }
    );
  }
}
