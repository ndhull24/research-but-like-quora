📚 Research-but-like-quora

A Quora-like discovery platform for research papers — powered by semantic search, AI ranking, and multi-source academic data.

🚀 What is this?

Research-but-like-quora helps researchers, students, and builders explore any topic by instantly discovering the most relevant academic papers — ranked by semantic similarity rather than keyword matching.

Instead of digging through Google Scholar, users get:
- AI-ranked papers
- Hover summaries
- Smart filters
- Research starter packs
- Saved reading lists

It feels like Quora for academic research.

🧠 Core Features
🔍 Semantic Research Search
Enter any topic like: “diffusion models for medical imaging”

The system:
- Queries Google Scholar (via SerpAPI), OpenAlex, and Semantic Scholar
- Merges and deduplicates papers
- Ranks them using sentence embeddings
- Returns papers sorted by true topic similarity

🧩 Multi-Source Data Fusion
We combine:
- SerpAPI (Google Scholar)
- OpenAlex
- Semantic Scholar
To maximize coverage, metadata, and reliability.

📊 Smart Ranking

Each paper gets:
- A similarity score (semantic closeness to your query)
- A hover summary (abstract or snippet)
- This gives you “what should I read first?” instantly.

🧠 Research Starter Pack

Click Starter Pack after a search and get:
- 5–8 suggested subtopics
- Key authors
- Key venues

A reading order:
- Surveys / Reviews
- Seminal papers
- Recent SOTA
This turns search results into a research roadmap.

🧭 Filters & Sorting

Sort by:
- Similarity
- Citation count
- Year

Filter by:
- Year range
- Has abstract
- Source (Scholar / OpenAlex / Semantic Scholar)

📌 Saved Reading Lists

Users can save papers to a persistent list (stored in browser storage) — perfect for building a reading plan.

⚡ Fast & Cheap via Caching

The backend caches:
- Search results (24 hours)
- Starter packs (24 hours)

This:
- Reduces API cost
- Makes repeated searches instant

🏗️ Architecture
[ Next.js Frontend ]
        |
        |  /api/search   /api/starter-pack
        v
[ Next.js API Proxy ]
        |
        v
[ FastAPI Backend ]
        |
        +--> SerpAPI (Google Scholar)
        +--> OpenAlex
        +--> Semantic Scholar
        |
        v
[ Embedding Model ]
        |
        v
[ Ranked Papers + Summaries ]


Why the proxy?
- No CORS
- Browser never sees API keys
- Stable production pattern

🛠 Tech Stack
Frontend:
- Next.js 15
- React
- TypeScript
- CSS-in-JS
- Backend
- FastAPI
- Python
- Sentence embeddings
- Async API calls
- Data Sources
- SerpAPI (Google Scholar)
- OpenAlex
- Semantic Scholar
- Caching
- In-memory TTL cache (24h)

▶️ How to Run
1. Clone
git clone https://github.com/<your-username>/research-but-like-quora.git
cd research-but-like-quora

2. Backend
cd backend
python -m venv .venv
.venv\Scripts\Activate
pip install -r requirements.txt

uvicorn app.main:app --reload --port 8000

Check:
http://127.0.0.1:8000/health

3. Frontend
4. cd frontend
npm install
npm run dev

Open:
http://localhost:3000

🔑 Environment Variables
Create backend/.env:
SERPAPI_KEY=your_serpapi_key
SEMANTIC_SCHOLAR_KEY=optional

(SerpAPI is required for Google Scholar.)

🎯 Why this project is powerful

This is not a search engine.
This is a research acceleration engine.

It:
- Eliminates keyword-hunting
- Guides reading order
- Reveals thought leaders
- Makes literature reviews faster

🧭 Roadmap

Planned upgrades:

- User accounts
- Saved collections in database
- PDF upload + citation graph
- “Ask the literature” chat
- LaTeX export
- Co-author graph

🧑‍💻 Built by

Navdeep Dhull
Master’s in Business Analytics & AI
Builder of AI-driven research & analytics systems
