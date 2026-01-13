import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("query") || "";
  const BACKEND_BASE = "http://127.0.0.1:8000";

  try {
    if (query.trim().length < 3) {
      return NextResponse.json({ query, subtopics: [], key_authors: [], key_venues: [], reading_order: { surveys: [], seminal: [], recent_sota: [] } });
    }

    const backendUrl = `${BACKEND_BASE}/starter_pack?query=${encodeURIComponent(query)}`;
    console.log("[proxy starter] ->", backendUrl);

    const r = await fetch(backendUrl, { cache: "no-store" });
    const raw = await r.text();
    if (!r.ok) return new NextResponse(raw || `Backend error HTTP ${r.status}`, { status: 502 });

    return NextResponse.json(raw ? JSON.parse(raw) : {});
  } catch (e: any) {
    console.error("[proxy starter] failed:", e?.stack || e?.message || e);
    return new NextResponse(e?.message || "fetch failed", { status: 500 });
  }
}
