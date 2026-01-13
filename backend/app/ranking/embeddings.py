from __future__ import annotations

from typing import List
import numpy as np
from sentence_transformers import SentenceTransformer

def cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    denom = (np.linalg.norm(a) * np.linalg.norm(b)) + 1e-12
    return float(np.dot(a, b) / denom)

class EmbedRanker:
    def __init__(self, model_name: str):
        self.model = SentenceTransformer(model_name)

    def score(self, query: str, docs: List[str]) -> List[float]:
        q_vec = self.model.encode([query], normalize_embeddings=True)[0]
        d_vecs = self.model.encode(docs, normalize_embeddings=True)
        return [cosine_sim(q_vec, v) for v in d_vecs]
