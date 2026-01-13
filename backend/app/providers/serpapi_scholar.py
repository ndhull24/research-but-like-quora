from __future__ import annotations

import re
from typing import Any, Dict, List

import httpx

from app.utils.text import extract_doi_from_text, normalize_doi

# If you already have a logger module, you can swap this out.
import logging
logger = logging.getLogger(__name__)


async def search_serpapi_scholar(query: str, api_key: str, limit: int = 10) -> List[Dict[str, Any]]:
    """
    SerpAPI Google Scholar search.

    IMPORTANT:
    - SerpAPI may return HTTP 200 with {"error": "..."}.
    - If api_key is missing, we return [] (but we log it so it doesn't look "mysteriously empty").
    """
    if not api_key:
        logger.warning("SERPAPI Scholar: api_key missing/empty -> returning []")
        return []

    params = {
        "engine": "google_scholar",
        "q": query,
        "api_key": api_key,
        "num": min(limit, 20),
        # Helpful defaults (optional but usually beneficial)
        "hl": "en",
        "no_cache": "true",
    }

    async with httpx.AsyncClient(timeout=30) as client:
        r = await client.get("https://serpapi.com/search.json", params=params)

        # SerpAPI sometimes returns non-200 for auth/quota; this will raise then upstream can count it as "bad"
        r.raise_for_status()

        # But SerpAPI can also return 200 with an error payload.
        data = r.json()

    # Detect 200-with-error payloads (very common with invalid key / quota / blocked)
    if isinstance(data, dict) and data.get("error"):
        err = str(data.get("error"))
        logger.warning(f"SERPAPI Scholar: API returned error payload (HTTP 200): {err}")
        return []

    organic = []
    if isinstance(data, dict):
        organic = data.get("organic_results") or []

    if not isinstance(organic, list) or len(organic) == 0:
        # Log a bit of metadata to help diagnose shape changes
        keys = list(data.keys()) if isinstance(data, dict) else type(data).__name__
        logger.info(f"SERPAPI Scholar: no organic_results found. top-level keys={keys}")
        return []

    out: List[Dict[str, Any]] = []
    for item in organic[:limit]:
        if not isinstance(item, dict):
            continue

        title = item.get("title") or ""
        link = item.get("link")
        snippet = item.get("snippet")

        cited_by = None
        inline = item.get("inline_links") or {}
        cited_by_obj = inline.get("cited_by") or {}
        if "total" in cited_by_obj:
            try:
                cited_by = int(cited_by_obj["total"])
            except Exception:
                cited_by = None

        pub_info = item.get("publication_info") or {}
        summary = pub_info.get("summary") or ""
        year = None
        m = re.search(r"\b(19|20)\d{2}\b", summary)
        if m:
            year = int(m.group(0))

        authors = []
        for a in (pub_info.get("authors") or []):
            if isinstance(a, dict):
                name = a.get("name")
                if name:
                    authors.append(name)

        doi = (
            extract_doi_from_text(snippet)
            or extract_doi_from_text(title)
            or extract_doi_from_text(link)
        )

        out.append(
            {
                "source": "serpapi_scholar",
                "title": title,
                "year": year,
                "authors": authors,
                "venue": None,
                "doi": normalize_doi(doi),
                "url": link,
                "abstract": None,
                "snippet": snippet,
                "citation_count": cited_by,
            }
        )

    return out
