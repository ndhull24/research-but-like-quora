# app/providers/openalex.py
from __future__ import annotations

from typing import Any, Dict, List
import httpx

from app.utils.text import normalize_doi, openalex_abstract_from_inverted_index

async def search_openalex(query: str, limit: int = 10) -> List[Dict[str, Any]]:
    params = {"search": query, "per-page": min(limit, 25)}

    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get("https://api.openalex.org/works", params=params)
        r.raise_for_status()
        data = r.json()

    out: List[Dict[str, Any]] = []
    for w in (data.get("results") or [])[:limit]:
        if not isinstance(w, dict):
            continue

        ids = w.get("ids") or {}
        doi = normalize_doi(ids.get("doi"))

        # ✅ FIX: source can be None
        pl = w.get("primary_location") or {}
        src = pl.get("source") or {}
        venue = src.get("display_name")

        abstract = openalex_abstract_from_inverted_index(w.get("abstract_inverted_index"))

        authors = []
        for au in (w.get("authorships") or []):
            name = (au.get("author") or {}).get("display_name")
            if name:
                authors.append(name)

        citation_count = w.get("cited_by_count")
        try:
            citation_count = int(citation_count) if citation_count is not None else None
        except Exception:
            citation_count = None

        out.append({
            "source": "openalex",
            "title": w.get("title") or "",
            "year": w.get("publication_year"),
            "authors": authors,
            "venue": venue,
            "doi": doi,
            "url": ids.get("openalex") or w.get("id"),
            "abstract": abstract,
            "snippet": None,
            "citation_count": citation_count,
        })

    return out or []
