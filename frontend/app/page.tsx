"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Paper = {
  source: string;                 // e.g., "openalex+semantic_scholar+serpapi_scholar"
  title: string;
  year?: number | null;
  authors: string[];
  venue?: string | null;
  doi?: string | null;
  url?: string | null;

  abstract?: string | null;
  snippet?: string | null;

  citation_count?: number | null;

  similarity_score: number;
  hover_summary: string;

  // Optional: preserved from serpapi if available
  scholar_url?: string | null;
};

type StarterPack = {
  query: string;
  subtopics: string[];
  key_authors: { name: string; count: number }[];
  key_venues: { name: string; count: number }[];
  reading_order: {
    surveys: Paper[];
    seminal: Paper[];
    recent_sota: Paper[];
  };
};

const SOURCE_LABELS: Record<string, string> = {
  serpapi_scholar: "Scholar",
  openalex: "OpenAlex",
  semantic_scholar: "Semantic Scholar",
};

function parseSources(s: string): string[] {
  return (s || "")
    .split("+")
    .map((x) => x.trim())
    .filter(Boolean);
}

function formatCitation(p: Paper): string {
  const authorStr =
    p.authors?.length ? p.authors.slice(0, 3).join(", ") + (p.authors.length > 3 ? ", et al." : "") : "Unknown authors";
  const yearStr = p.year ? `(${p.year})` : "(n.d.)";
  const venueStr = p.venue ? ` ${p.venue}.` : "";
  const doiStr = p.doi ? ` https://doi.org/${p.doi}` : "";
  return `${authorStr} ${yearStr}. ${p.title}.${venueStr}${doiStr}`.trim();
}

function googleScholarSearchUrl(title: string): string {
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(title)}`;
}

export default function Home() {
  // Search
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>(""); // clean status line
  const [error, setError] = useState<string>("");

  // Results
  const [results, setResults] = useState<Paper[]>([]);
  const [loading, setLoading] = useState(false);

  // Pagination / “all results possible”
  const [page, setPage] = useState(0);
  const [pageSize] = useState(20);
  const [limitPerSource, setLimitPerSource] = useState(25); // you can push up to 50
  const [hasMore, setHasMore] = useState(false);

  // Filters / sorting
  const [sortBy, setSortBy] = useState<"similarity" | "citations" | "year">("similarity");
  const [yearMin, setYearMin] = useState<number | "">("");
  const [yearMax, setYearMax] = useState<number | "">("");
  const [hasAbstractOnly, setHasAbstractOnly] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<"" | "serpapi_scholar" | "openalex" | "semantic_scholar">("");

  // Hover popover
  const [hovered, setHovered] = useState<Paper | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ x: number; y: number } | null>(null);
  const hoverTimer = useRef<number | null>(null);

  // Starter pack
  const [starterPack, setStarterPack] = useState<StarterPack | null>(null);
  const [starterLoading, setStarterLoading] = useState(false);
  const [starterError, setStarterError] = useState("");

  // Saved list (simple persistence)
  const [saved, setSaved] = useState<Record<string, Paper>>({});

  // Load saved list on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem("Research-but-like-quora_saved") || "{}";
      setSaved(JSON.parse(raw));
    } catch {
      setSaved({});
    }
  }, []);

  function persistSaved(next: Record<string, Paper>) {
    setSaved(next);
    try {
      localStorage.setItem("Research-but-like-quora_saved", JSON.stringify(next));
    } catch {}
  }

  function paperKey(p: Paper): string {
    return p.doi || `${p.title}|${p.year || ""}`;
  }

  async function fetchSearch({ q, nextPage, append }: { q: string; nextPage: number; append: boolean }) {
    setLoading(true);
    setError("");
    setStatus("Searching…");

    try {
      const r = await fetch(
        `/api/search?query=${encodeURIComponent(q)}&limit_per_source=${limitPerSource}&page=${nextPage}&page_size=${pageSize}`,
        { cache: "no-store" }
      );
      const raw = await r.text();

      if (!r.ok) throw new Error(raw || `HTTP ${r.status}`);

      const payload = raw ? JSON.parse(raw) : { results: [], meta: {} };
      const newResults: Paper[] = payload.results || [];

      // If you want “all results possible”, we keep letting the user load pages.
      // hasMore comes from backend meta; fallback: if we received full page.
      const meta = payload.meta || {};
      const more = typeof meta.has_more === "boolean" ? meta.has_more : newResults.length === pageSize;
      setHasMore(more);

      setResults((prev) => (append ? [...prev, ...newResults] : newResults));
      setStatus(`${append ? "Loaded more" : "Found"} ${append ? (results.length + newResults.length) : newResults.length} results`);
    } catch (e: any) {
      setError(e?.message || "Search failed");
      setStatus("");
      if (!append) setResults([]);
      setHasMore(false);
    } finally {
      setLoading(false);
    }
  }

  // Debounced search on query change
  useEffect(() => {
    if (query.trim().length < 3) {
      setResults([]);
      setStatus("");
      setError("");
      setPage(0);
      setHasMore(false);
      setStarterPack(null);
      setStarterError("");
      return;
    }

    const t = window.setTimeout(() => {
      setPage(0);
      setStarterPack(null);
      setStarterError("");
      fetchSearch({ q: query.trim(), nextPage: 0, append: false });
    }, 350);

    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, limitPerSource, pageSize]);

  // Derived list: filter + sort (client-side, fast)
  const filteredAndSorted = useMemo(() => {
    let arr = [...results];

    // Filter: year range
    if (yearMin !== "") arr = arr.filter((p) => (p.year ?? -9999) >= Number(yearMin));
    if (yearMax !== "") arr = arr.filter((p) => (p.year ?? 9999) <= Number(yearMax));

    // Filter: abstract
    if (hasAbstractOnly) arr = arr.filter((p) => !!p.abstract);

    // Filter: source
    if (sourceFilter) {
      arr = arr.filter((p) => parseSources(p.source).includes(sourceFilter));
    }

    // Sort
    if (sortBy === "similarity") {
      arr.sort((a, b) => (b.similarity_score ?? 0) - (a.similarity_score ?? 0));
    } else if (sortBy === "citations") {
      arr.sort((a, b) => (b.citation_count ?? -1) - (a.citation_count ?? -1));
    } else if (sortBy === "year") {
      arr.sort((a, b) => (b.year ?? -9999) - (a.year ?? -9999));
    }

    return arr;
  }, [results, sortBy, yearMin, yearMax, hasAbstractOnly, sourceFilter]);

  async function fetchStarterPack() {
    setStarterLoading(true);
    setStarterError("");
    try {
      const r = await fetch(`/api/starter-pack?query=${encodeURIComponent(query.trim())}`, { cache: "no-store" });
      const raw = await r.text();
      if (!r.ok) throw new Error(raw || `HTTP ${r.status}`);
      const data = raw ? JSON.parse(raw) : null;
      setStarterPack(data);
    } catch (e: any) {
      setStarterError(e?.message || "Failed to build starter pack");
      setStarterPack(null);
    } finally {
      setStarterLoading(false);
    }
  }

  function onHoverStart(p: Paper, evt: React.MouseEvent) {
    // slight delay to avoid popover flicker when moving mouse
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    const rect = (evt.currentTarget as HTMLElement).getBoundingClientRect();

    hoverTimer.current = window.setTimeout(() => {
      setHovered(p);
      setPopoverPos({ x: rect.left + rect.width * 0.65, y: rect.top + window.scrollY + 8 });
    }, 180);
  }

  function onHoverEnd() {
    if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    setHovered(null);
    setPopoverPos(null);
  }

  async function copyCitation(p: Paper) {
    const text = formatCitation(p);
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Citation copied ✅");
      window.setTimeout(() => setStatus(""), 1200);
    } catch {
      setStatus("Copy failed (browser blocked clipboard)");
      window.setTimeout(() => setStatus(""), 1800);
    }
  }

  return (
    <main style={{ maxWidth: 1100, margin: "36px auto", padding: "0 16px", fontFamily: "system-ui, -apple-system" }}>
      <h1 style={{ fontSize: 36, marginBottom: 8 }}>Research-but-like-quora</h1>
      <p style={{ color: "#555", marginTop: 0, marginBottom: 16 }}>
        Quora-like discovery for research papers — ranked by semantic relevance.
      </p>

      {/* Search row */}
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g., diffusion models for medical imaging"
          style={{
            flex: "1 1 380px",
            padding: "14px 16px",
            fontSize: 16,
            borderRadius: 12,
            border: "1px solid #ccc",
            outline: "none",
          }}
        />

        <button
          onClick={() => fetchStarterPack()}
          disabled={starterLoading || query.trim().length < 3}
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            border: "1px solid #ccc",
            background: starterLoading ? "#f2f2f2" : "white",
            cursor: starterLoading || query.trim().length < 3 ? "not-allowed" : "pointer",
            fontWeight: 600,
          }}
          title="Build a research starter pack (subtopics + reading order)"
        >
          {starterLoading ? "Building…" : "Starter Pack"}
        </button>

        <button
          onClick={() => {
            // “All results possible”: increase per-source limit (bounded) and re-run.
            setLimitPerSource((v) => Math.min(50, v + 5));
            setStatus("Increasing results per source…");
          }}
          disabled={query.trim().length < 3}
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            border: "1px solid #ccc",
            background: "white",
            cursor: query.trim().length < 3 ? "not-allowed" : "pointer",
            fontWeight: 600,
          }}
          title="Fetch more results per source (up to 50)"
        >
          More per source ({limitPerSource})
        </button>
      </div>

      {/* Status line (replaces debug block) */}
      <div style={{ marginTop: 10, minHeight: 22, color: error ? "#b00020" : "#333" }}>
        {loading ? "Searching…" : error ? `Error: ${error}` : status ? status : results.length ? `${results.length} results loaded` : ""}
      </div>

      {/* Controls: filters + sort */}
      <div
        style={{
          marginTop: 12,
          padding: 12,
          border: "1px solid #e6e6e6",
          borderRadius: 14,
          display: "flex",
          gap: 14,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Sort
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} style={{ padding: "6px 8px", borderRadius: 10 }}>
            <option value="similarity">Similarity</option>
            <option value="citations">Citations</option>
            <option value="year">Year</option>
          </select>
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Year min
          <input
            value={yearMin}
            onChange={(e) => setYearMin(e.target.value ? Number(e.target.value) : "")}
            style={{ width: 96, padding: "6px 8px", borderRadius: 10, border: "1px solid #ccc" }}
            placeholder="e.g. 2018"
          />
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Year max
          <input
            value={yearMax}
            onChange={(e) => setYearMax(e.target.value ? Number(e.target.value) : "")}
            style={{ width: 96, padding: "6px 8px", borderRadius: 10, border: "1px solid #ccc" }}
            placeholder="e.g. 2025"
          />
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Source
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as any)} style={{ padding: "6px 8px", borderRadius: 10 }}>
            <option value="">All</option>
            <option value="serpapi_scholar">Scholar (SerpApi)</option>
            <option value="openalex">OpenAlex</option>
            <option value="semantic_scholar">Semantic Scholar</option>
          </select>
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={hasAbstractOnly} onChange={(e) => setHasAbstractOnly(e.target.checked)} />
          Has abstract
        </label>

        <div style={{ marginLeft: "auto", color: "#555" }}>
          Showing <b>{filteredAndSorted.length}</b> / {results.length}
        </div>
      </div>

      {/* Starter pack */}
      <div style={{ marginTop: 14 }}>
        {starterError && <div style={{ color: "#b00020" }}>Starter pack error: {starterError}</div>}

        {starterPack && (
          <div style={{ border: "1px solid #e6e6e6", borderRadius: 14, padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>Research Starter Pack</div>
                <div style={{ color: "#555", marginTop: 4 }}>For: <b>{starterPack.query}</b></div>
              </div>
            </div>

            <div style={{ marginTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700 }}>Subtopics to explore</div>
                <ul>
                  {starterPack.subtopics.map((s) => (
                    <li key={s}>
                      <button
                        style={{ border: "none", background: "transparent", color: "#0b5bd3", cursor: "pointer", padding: 0 }}
                        onClick={() => setQuery(s)}
                        title="Search this subtopic"
                      >
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <div style={{ fontWeight: 700 }}>Key authors & venues</div>
                <div style={{ marginTop: 6, color: "#555" }}>
                  Authors:{" "}
                  {starterPack.key_authors.slice(0, 6).map((a) => (
                    <span key={a.name} style={{ marginRight: 8 }}>
                      <b>{a.name}</b> ({a.count})
                    </span>
                  ))}
                </div>
                <div style={{ marginTop: 8, color: "#555" }}>
                  Venues:{" "}
                  {starterPack.key_venues.slice(0, 6).map((v) => (
                    <span key={v.name} style={{ marginRight: 8 }}>
                      <b>{v.name}</b> ({v.count})
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14 }}>
              <StarterColumn title="Surveys / Reviews" papers={starterPack.reading_order.surveys} />
              <StarterColumn title="Seminal (older + influential)" papers={starterPack.reading_order.seminal} />
              <StarterColumn title="Recent SOTA" papers={starterPack.reading_order.recent_sota} />
            </div>
          </div>
        )}
      </div>

      {/* Results list */}
      <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
        {filteredAndSorted.map((p, idx) => {
          const k = paperKey(p);
          const isSaved = !!saved[k];
          return (
            <div
              key={`${k}-${idx}`}
              onMouseEnter={(e) => onHoverStart(p, e)}
              onMouseLeave={() => onHoverEnd()}
              style={{
                border: "1px solid #e0e0e0",
                borderRadius: 14,
                padding: 14,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <div style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.25 }}>
                  {p.url ? (
                    <a href={p.url} target="_blank" rel="noreferrer" style={{ color: "#111", textDecoration: "none" }}>
                      {p.title}
                    </a>
                  ) : (
                    p.title
                  )}
                </div>

                <div style={{ fontSize: 13, whiteSpace: "nowrap", color: "#333" }}>
                  Score: <b>{Math.round((p.similarity_score || 0) * 100)}</b>
                </div>
              </div>

              <div style={{ marginTop: 6, fontSize: 13, color: "#555" }}>
                {(p.authors?.slice(0, 4).join(", ") || "Unknown authors")}
                {p.year ? ` • ${p.year}` : ""}
                {p.venue ? ` • ${p.venue}` : ""}
              </div>

              <div style={{ marginTop: 8, fontSize: 13, color: "#555", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ background: "#f4f4f4", padding: "4px 10px", borderRadius: 999 }}>
                  {parseSources(p.source).map((s) => SOURCE_LABELS[s] || s).join(" + ")}
                </span>

                {typeof p.citation_count === "number" && (
                  <span>Citations: <b>{p.citation_count}</b></span>
                )}

                {p.doi && (
                  <span>
                    DOI: <code>{p.doi}</code>
                  </span>
                )}

                <button
                  onClick={() => {
                    if (isSaved) {
                      const next = { ...saved };
                      delete next[k];
                      persistSaved(next);
                      setStatus("Removed from saved");
                      window.setTimeout(() => setStatus(""), 800);
                    } else {
                      persistSaved({ ...saved, [k]: p });
                      setStatus("Saved ✅");
                      window.setTimeout(() => setStatus(""), 800);
                    }
                  }}
                  style={{
                    marginLeft: "auto",
                    padding: "6px 10px",
                    borderRadius: 10,
                    border: "1px solid #ccc",
                    background: "white",
                    cursor: "pointer",
                    fontWeight: 650,
                  }}
                  title="Save this paper"
                >
                  {isSaved ? "Saved ★" : "Save"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Load more */}
      <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>
        <button
          onClick={() => {
            const next = page + 1;
            setPage(next);
            fetchSearch({ q: query.trim(), nextPage: next, append: true });
          }}
          disabled={loading || query.trim().length < 3 || !hasMore}
          style={{
            padding: "12px 16px",
            borderRadius: 12,
            border: "1px solid #ccc",
            background: !hasMore ? "#f4f4f4" : "white",
            cursor: loading || !hasMore ? "not-allowed" : "pointer",
            fontWeight: 700,
          }}
          title={!hasMore ? "No more pages from current fetch limits" : "Load the next page"}
        >
          {loading ? "Loading…" : hasMore ? "Load more" : "No more results"}
        </button>
      </div>

      {/* Saved section */}
      <div style={{ marginTop: 24, borderTop: "1px solid #eee", paddingTop: 16 }}>
        <div style={{ fontWeight: 800, fontSize: 16 }}>Saved list ({Object.keys(saved).length})</div>
        {Object.keys(saved).length === 0 ? (
          <div style={{ color: "#555", marginTop: 8 }}>Save papers to build your reading list.</div>
        ) : (
          <div style={{ marginTop: 10, display: "grid", gap: 10 }}>
            {Object.values(saved).slice(0, 20).map((p, i) => (
              <div key={`${paperKey(p)}-${i}`} style={{ padding: 12, border: "1px solid #eee", borderRadius: 12 }}>
                <div style={{ fontWeight: 700 }}>
                  {p.url ? (
                    <a href={p.url} target="_blank" rel="noreferrer" style={{ color: "#111", textDecoration: "none" }}>
                      {p.title}
                    </a>
                  ) : (
                    p.title
                  )}
                </div>
                <div style={{ marginTop: 6, color: "#555", fontSize: 13 }}>
                  {p.year ? `${p.year} • ` : ""}{p.venue || "Unknown venue"}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Hover popover */}
      {hovered && popoverPos && (
        <div
          onMouseEnter={() => {
            // keep it open if user moves into popover
            if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
          }}
          onMouseLeave={() => onHoverEnd()}
          style={{
            position: "absolute",
            left: Math.min(popoverPos.x, window.innerWidth - 420),
            top: popoverPos.y,
            width: 400,
            zIndex: 9999,
            background: "white",
            border: "1px solid #ddd",
            borderRadius: 14,
            boxShadow: "0 12px 30px rgba(0,0,0,0.12)",
            padding: 12,
          }}
        >
          <div style={{ fontWeight: 800, fontSize: 14, lineHeight: 1.25 }}>
            {hovered.title}
          </div>

          <div style={{ marginTop: 6, fontSize: 13, color: "#555" }}>
            {hovered.year ? <b>{hovered.year}</b> : null}
            {hovered.venue ? ` • ${hovered.venue}` : ""}
            {typeof hovered.citation_count === "number" ? ` • Citations: ${hovered.citation_count}` : ""}
          </div>

          <div style={{ marginTop: 10, fontSize: 13, color: "#333" }}>
            {hovered.hover_summary || "No summary available."}
          </div>

          <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a
              href={hovered.url || googleScholarSearchUrl(hovered.title)}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: "6px 10px",
                borderRadius: 10,
                border: "1px solid #ccc",
                textDecoration: "none",
                color: "#111",
                fontWeight: 700,
              }}
              title="Open paper"
            >
              Open paper
            </a>

            <a
              href={hovered.scholar_url || googleScholarSearchUrl(hovered.title)}
              target="_blank"
              rel="noreferrer"
              style={{
                padding: "6px 10px",
                borderRadius: 10,
                border: "1px solid #ccc",
                textDecoration: "none",
                color: "#111",
                fontWeight: 700,
              }}
              title="Open in Google Scholar"
            >
              Open in Scholar
            </a>

            <button
              onClick={() => copyCitation(hovered)}
              style={{
                padding: "6px 10px",
                borderRadius: 10,
                border: "1px solid #ccc",
                background: "white",
                cursor: "pointer",
                fontWeight: 800,
              }}
              title="Copy a quick citation string"
            >
              Copy citation
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function StarterColumn({ title, papers }: { title: string; papers: Paper[] }) {
  return (
    <div style={{ border: "1px solid #eee", borderRadius: 12, padding: 12 }}>
      <div style={{ fontWeight: 800 }}>{title}</div>
      <div style={{ marginTop: 8, display: "grid", gap: 8 }}>
        {papers?.slice(0, 5)?.map((p, i) => (
          <div key={`${p.doi || p.title}-${i}`} style={{ fontSize: 13 }}>
            {p.url ? (
              <a href={p.url} target="_blank" rel="noreferrer" style={{ color: "#0b5bd3", textDecoration: "none" }}>
                {p.title}
              </a>
            ) : (
              p.title
            )}
            <div style={{ color: "#555" }}>
              {p.year ? `${p.year}` : "n.d."}
              {typeof p.citation_count === "number" ? ` • cites: ${p.citation_count}` : ""}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
