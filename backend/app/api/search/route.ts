import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const query = searchParams.get("query") || "";
  const limit = searchParams.get("limit_per_source") || "10";

  const r = await fetch(
    `http://127.0.0.1:8000/search?query=${encodeURIComponent(query)}&limit_per_source=${encodeURIComponent(limit)}`,
    { cache: "no-store" }
  );

  const text = await r.text();
  return new NextResponse(text, {
    status: r.status,
    headers: { "Content-Type": "application/json" },
  });
}
