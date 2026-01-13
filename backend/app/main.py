from __future__ import annotations

import re
import traceback
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.utils.cache import TTLCache
from app.config import (
    API_TITLE,
    API_VERSION,
    SERPAPI_KEY,
    SEMANTIC_SCHOLAR_KEY,
    EMBED_MODEL_NAME,
)
from app.providers.serpapi_scholar import search_serpapi_scholar
from app.providers.openalex import search_openalex
from app.providers.semantic_scholar import search_semantic_scholar
from app.ranking.embeddings import EmbedRanker
from app.utils.text import normalize_doi

app = FastAPI(title=API_TITLE, version=API_VERSION)

# CORS (optional; proxy route avoids needing this, but it's fine to keep)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten later
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

ranker = EmbedRanker(EMBED_MODEL_NAME)

# ✅ Simple in-memory caches (24h TTL for search + starter pack)
SEARCH_CACHE = TTLCache()
STARTER_CACHE = TTLCache()


class Paper(BaseModel):
    source: str
    title: str
    year: Optional[int] = None
    authors: List[str] = []
    venue: Optional[str] = None
    doi: Optional[str] = None
    url: Optional[str] = None
    abstract: Optional[str] = None
    snippet: Optional[str] = None
    citation_count: Optional[int] = None
    similarity_score: float = 0.0
    hover_summary: str = ""


class SearchResponse(BaseModel):
    query: str
    results: List[Paper]


def pick_hover_summary(p: Dict[str, Any]) -> str:
    abstract = p.get("abstract")
    snippet = p.get("snippet")
    title = p.get("title") or ""
    if abstract:
        return abstract[:280] + ("…" if len(abstract) > 280 else "")
    if snippet:
        return snippet[:280] + ("…" if len(snippet) > 280 else "")
    return title


def merge_papers(*lists: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    by_key: Dict[str, Dict[str, Any]] = {}

    def title_key(t: str) -> str:
        t = (t or "").lower().strip()
        t = re.sub(r"\s+", " ", t)
        t = re.sub(r"[^a-z0-9\s]", "", t)
        return t

    for papers in lists:
        if not papers:
            continue

        for p in papers:
            if not isinstance(p, dict):
                continue

            doi = normalize_doi(p.get("doi"))
            p["doi"] = doi

            title = (p.get("title") or "").strip()
            year = p.get("year")
            k = f"doi:{doi}" if doi else f"title:{title_key(title)}|year:{year or ''}"

            if k not in by_key:
                by_key[k] = p
            else:
                cur = by_key[k]
                cur["source"] = f"{cur.get('source','')}+{p.get('source','')}".strip("+")

                for fld in ["url", "venue", "year", "doi"]:
                    if not cur.get(fld) and p.get(fld):
                        cur[fld] = p[fld]

                if (not cur.get("authors")) and p.get("authors"):
                    cur["authors"] = p["authors"]

                if not cur.get("abstract") and p.get("abstract"):
                    cur["abstract"] = p["abstract"]

                if not cur.get("snippet") and p.get("snippet"):
                    cur["snippet"] = p["snippet"]

                c1 = cur.get("citation_count")
                c2 = p.get("citation_count")
                if c1 is None and c2 is not None:
                    cur["citation_count"] = c2
                elif c1 is not None and c2 is not None:
                    try:
                        cur["citation_count"] = max(int(c1), int(c2))
                    except Exception:
                        pass

    return list(by_key.values())


@app.get("/health")
def health():
    return {"ok": True}


@app.get("/search")
async def search(
    query: str = Query(..., min_length=3),
    limit_per_source: int = Query(25, ge=1, le=50),
    page: int = Query(0, ge=0),
    page_size: int = Query(20, ge=5, le=50),
):
    """
    Search + rank papers.
    - Caches full ranked list for 24h (per query + limit_per_source)
    - Returns paginated results (page/page_size) with meta.has_more
    """
    try:
        q = query.strip()
        cache_key = f"search::{q}::lps={limit_per_source}"

        full = SEARCH_CACHE.get(cache_key)
        if full is None:
            serp = await search_serpapi_scholar(q, SERPAPI_KEY, limit=limit_per_source)
            oa = await search_openalex(q, limit=limit_per_source)
            s2 = await search_semantic_scholar(q, SEMANTIC_SCHOLAR_KEY, limit=limit_per_source)

            merged = merge_papers(serp, oa, s2)

            docs: List[str] = []
            safe_merged: List[Dict[str, Any]] = []
            for p in merged:
                if not isinstance(p, dict):
                    continue
                safe_merged.append(p)

                text = (p.get("title") or "")
                if p.get("abstract"):
                    text += "\n" + p["abstract"]
                elif p.get("snippet"):
                    text += "\n" + p["snippet"]
                docs.append(text)

            merged = safe_merged
            scores = ranker.score(q, docs)

            full_items: List[Dict[str, Any]] = []
            for p, sc in zip(merged, scores):
                p["similarity_score"] = float(sc)
                p["hover_summary"] = pick_hover_summary(p)
                # convert to plain dict so it can be cached + returned
                full_items.append(Paper(**p).model_dump())

            full_items.sort(key=lambda x: x.get("similarity_score", 0.0), reverse=True)

            # Cache for 24h
            SEARCH_CACHE.set(cache_key, full_items, ttl_s=24 * 3600)
            full = full_items

        start = page * page_size
        end = start + page_size
        page_items = full[start:end]
        has_more = end < len(full)

        return {
            "query": q,
            "results": page_items,
            "meta": {
                "page": page,
                "page_size": page_size,
                "total_ranked": len(full),
                "has_more": has_more,
                "limit_per_source": limit_per_source,
            },
        }

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/starter_pack")
async def starter_pack(query: str = Query(..., min_length=3)):
    """
    Research Starter Pack:
    - 5–8 subtopics
    - key authors & venues
    - reading order: surveys / seminal / recent SOTA
    Cached for 24h.
    """
    try:
        q = query.strip()
        ck = f"starter::{q}"
        cached = STARTER_CACHE.get(ck)
        if cached is not None:
            return cached

        # Prefer cached ranked search, otherwise compute a small batch
        base_key = f"search::{q}::lps=25"
        ranked = SEARCH_CACHE.get(base_key)

        if ranked is None:
            serp = await search_serpapi_scholar(q, SERPAPI_KEY, limit=25)
            oa = await search_openalex(q, limit=25)
            s2 = await search_semantic_scholar(q, SEMANTIC_SCHOLAR_KEY, limit=25)

            merged = merge_papers(serp, oa, s2)

            docs: List[str] = []
            safe_merged: List[Dict[str, Any]] = []
            for p in merged:
                if not isinstance(p, dict):
                    continue
                safe_merged.append(p)
                text = (p.get("title") or "")
                if p.get("abstract"):
                    text += "\n" + p["abstract"]
                elif p.get("snippet"):
                    text += "\n" + p["snippet"]
                docs.append(text)

            merged = safe_merged
            scores = ranker.score(q, docs)

            ranked_items: List[Dict[str, Any]] = []
            for p, sc in zip(merged, scores):
                p["similarity_score"] = float(sc)
                p["hover_summary"] = pick_hover_summary(p)
                ranked_items.append(Paper(**p).model_dump())

            ranked_items.sort(key=lambda x: x.get("similarity_score", 0.0), reverse=True)
            ranked = ranked_items

        top = ranked[:80]

        # Subtopics (lightweight keyword extraction from titles)
        stop = {
            "a", "an", "the", "and", "or", "for", "to", "of", "in", "on", "with",
            "via", "using", "towards", "toward", "from", "by", "at", "as", "based",
            "models", "model", "study", "analysis", "approach", "method"
        }
        freq: Dict[str, int] = {}
        for p in top:
            title = (p.get("title") or "").lower()
            words = re.findall(r"[a-z]{3,}", title)
            for w in words:
                if w in stop:
                    continue
                freq[w] = freq.get(w, 0) + 1

        subtopics = [w for (w, _) in sorted(freq.items(), key=lambda x: x[1], reverse=True)[:12]]
        subtopics_out = [f"{w} {q}".strip() for w in subtopics][:8]

        # Key authors & venues
        author_counts: Dict[str, int] = {}
        venue_counts: Dict[str, int] = {}
        for p in top:
            for a in (p.get("authors") or [])[:8]:
                author_counts[a] = author_counts.get(a, 0) + 1
            v = p.get("venue")
            if v:
                venue_counts[v] = venue_counts.get(v, 0) + 1

        key_authors = [{"name": k, "count": v} for k, v in sorted(author_counts.items(), key=lambda x: x[1], reverse=True)[:10]]
        key_venues = [{"name": k, "count": v} for k, v in sorted(venue_counts.items(), key=lambda x: x[1], reverse=True)[:10]]

        def is_survey(p: Dict[str, Any]) -> bool:
            t = (p.get("title") or "").lower()
            return ("survey" in t) or ("review" in t) or ("comprehensive" in t)

        surveys = [p for p in top if is_survey(p)][:10]

        # Seminal: older + high citations
        seminal = sorted(
            [p for p in top if p.get("year")],
            key=lambda p: ((p.get("year") or 9999), -(p.get("citation_count") or 0)),
        )[:10]

        # Recent SOTA: newer + high citations
        recent = sorted(
            [p for p in top if p.get("year")],
            key=lambda p: (-(p.get("year") or 0), -(p.get("citation_count") or 0)),
        )[:10]

        out = {
            "query": q,
            "subtopics": subtopics_out,
            "key_authors": key_authors,
            "key_venues": key_venues,
            "reading_order": {
                "surveys": surveys[:5],
                "seminal": seminal[:5],
                "recent_sota": recent[:5],
            },
        }

        STARTER_CACHE.set(ck, out, ttl_s=24 * 3600)
        return out

    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))