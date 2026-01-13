# app/config.py
from __future__ import annotations

import os
from dotenv import load_dotenv

# Load env vars from:
# 1) backend/.env (recommended)
# 2) system environment
load_dotenv()

SERPAPI_KEY = (os.getenv("SERPAPI_KEY") or "").strip()
SEMANTIC_SCHOLAR_KEY = (os.getenv("SEMANTIC_SCHOLAR_KEY") or "").strip()

# Embedding model
EMBED_MODEL_NAME = (os.getenv("EMBED_MODEL_NAME") or "sentence-transformers/all-MiniLM-L6-v2").strip()

# Server
API_TITLE = "Researchora API"
API_VERSION = "0.1.0"
