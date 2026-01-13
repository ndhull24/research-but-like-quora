from __future__ import annotations

import re
from typing import Dict, List, Optional

_DOI_RE = re.compile(r"\b10\.\d{4,9}/[-._;()/:A-Z0-9]+\b", re.IGNORECASE)

def normalize_doi(doi: Optional[str]) -> Optional[str]:
    if not doi:
        return None
    doi = doi.strip()
    doi = doi.replace("https://doi.org/", "").replace("http://doi.org/", "")
    doi = doi.lower()
    return doi or None

def extract_doi_from_text(text: Optional[str]) -> Optional[str]:
    if not text:
        return None
    m = _DOI_RE.search(text)
    return normalize_doi(m.group(0)) if m else None

def openalex_abstract_from_inverted_index(inv: Optional[Dict[str, List[int]]]) -> Optional[str]:
    """
    OpenAlex abstracts are provided as an inverted index rather than plain text. 
    Reconstruct a readable abstract by placing words at their positions.
    """
    if not inv:
        return None

    max_pos = 0
    for positions in inv.values():
        if positions:
            max_pos = max(max_pos, max(positions))

    tokens = [""] * (max_pos + 1)
    for word, positions in inv.items():
        for p in positions:
            if 0 <= p < len(tokens):
                tokens[p] = word

    text = " ".join(t for t in tokens if t).strip()
    return text or None
