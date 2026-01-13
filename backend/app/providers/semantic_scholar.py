from __future__ import annotations

from typing import Any, Dict, List
import asyncio
import httpx

async def search_semantic_scholar(query: str, api_key: str = "", limit: int = 10) -> List[Dict[str, Any]]:
    headers = {}
    if api_key:
        headers["x-api-key"] = api_key

    params = {
        "query": query,
        "limit": min(limit, 25),
        "fields": ",".join([
            "title",
            "year",
            "authors",
            "venue",
            "abstract",
            "url",
            "externalIds",
            "citationCount",
        ]),
    }

    url = "https://api.semanticscholar.org/graph/v1/paper/search"

    async with httpx.AsyncClient(timeout=30, headers=headers) as client:
        # ✅ Small retry on 429 with backoff (2 attempts)
        for attempt in range(2):
            r = await client.get(url, params=params)

            if r.status_code == 429:
                # Rate limited: backoff then retry once
                if attempt == 0:
                    await asyncio.sleep(1.5)
                    continue
                # still rate-limited after retry: degrade gracefully
                return []

            # If other 4xx/5xx: don't crash the whole app; just return []
            if r.status_code >= 400:
                return []

            data = r.json()
            break

    out: List[Dict[str, Any]] = []
    for p in (data.get("data") or [])[:limit]:
        if not isinstance(p, dict):
            continue

        external = p.get("externalIds") or {}
        doi = external.get("DOI")
        doi = doi.strip().lower() if isinstance(doi, str) else None

        authors = []
        for a in (p.get("authors") or []):
            name = a.get("name") if isinstance(a, dict) else None
            if name:
                authors.append(name)

        citation_count = p.get("citationCount")
        try:
            citation_count = int(citation_count) if citation_count is not None else None
        except Exception:
            citation_count = None

        out.append({
            "source": "semantic_scholar",
            "title": p.get("title") or "",
            "year": p.get("year"),
            "authors": authors,
            "venue": p.get("venue"),
            "doi": doi,
            "url": p.get("url"),
            "abstract": p.get("abstract"),
            "snippet": None,
            "citation_count": citation_count,
        })

    return out
