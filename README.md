# Urban Company — AI Customer Discovery Engine

An evidence-first, production-ready AI Customer Discovery Engine built for the **Consumer Growth Team at Urban Company** to discover the real drivers behind **repeat and non-repeat customer behaviour within 90 days of a completed booking**.

> **Methodological Guardrail:** Only real, traceable, publicly accessible evidence (`GENUINE` and `UNVERIFIED`) is permitted in the research dataset. Synthetic/`DEMO` records are strictly rejected. **InstaHelp** is automatically flagged and excluded from the 90-day core repeat-booking metric cohort.

---

## Architecture

- **Frontend (`src/`):** React 19 + Vite + Tailwind CSS v4 + Recharts + Lucide Icons across 10 research pages:
  1. Overview Dashboard
  2. Data Collection (Automated connectors + Manual URL/CSV/JSON import)
  3. Research Sources (9 modular source connectors & access diagnostics)
  4. Customer Feedback Explorer (Searchable, filterable verbatim records + detail inspector)
  5. Behaviour Analysis (10 Dimensions A–J, Research Questions RQ1–RQ10, Facts vs Interpretations, Contradictions, Grounded Q&A)
  6. Theme Classification (Dynamic clusters with verbatim quotes)
  7. Opportunity Analysis (Transparent 6-criteria weighted matrix; excludes discounts/coupons/memberships/pricing/pro-earnings)
  8. Evidence Log (Human-in-the-loop validation, agreement/error rates, immutable AI prediction history)
  9. Data Quality & Bias Detection (7 explicit bias checks + primary research recommendations)
  10. Settings & API Configuration (Gemini / OpenAI / Anthropic Claude / Deterministic + Exports & Backups)
- **Backend (`server/`):** Node.js + Express 5 modular REST API (`server/routes/api.js`)
  - `server/connectors/`: Modular source connectors (`appleAppStoreConnector`, `googlePlayConnector`, `youtubeConnector`, `redditConnector`, `trustpilotConsumerConnector`, `socialMediaConnector`, `investorDocsConnector`, `webArticlesConnector`, `manualImportConnector`)
  - `server/pipeline/`: Anti-DEMO normalizer, AI/Deterministic analyzer, Bias detector, Opportunity scorer
  - `server/storage/repository.js`: Atomic JSON persistence with automatic timestamped backups in `DATA_DIR/backups/`
- **Tests (`tests/`):** Node built-in test runner (`node --test tests/**/*.test.js`) covering unit & end-to-end API integration tests.

---

## Local Setup & Startup

### Prerequisites
- Node.js `>= 20` (tested on `v22.23.2`)
- npm `>= 10`

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Optional for Live LLM & API Sources)
```bash
cp .env.example .env
```
Edit `.env` to configure any optional credentials (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `YOUTUBE_API_KEY`, `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `X_BEARER_TOKEN`, `TAVILY_API_KEY`).
If no external LLM key is configured, the transparent deterministic evidence engine runs out of the box.

### 3. Run Locally
Run backend and frontend together:
```bash
npm run dev:all
```
Or in separate terminals:
```bash
# Terminal 1: Backend API (http://127.0.0.1:3001)
npm run server

# Terminal 2: Frontend Vite dev server (http://127.0.0.1:5173)
npm run dev
```

### 4. Build Production Frontend & Verify
```bash
npm run build
npm test
npm run lint
```

---

## Render Deployment Readiness (When Ready)

1. Use `render.yaml` (or configure a Node Web Service with Build Command `npm install && npm run build` and Start Command `npm run server`).
2. Attach a Render **Persistent Disk** mounted at `/var/data` and set `DATA_DIR=/var/data` so research records, evidence logs, and backups survive restarts and redeploys.
3. Configure secrets (`GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`, etc.) in Render Environment Variables—never in GitHub or frontend code.
