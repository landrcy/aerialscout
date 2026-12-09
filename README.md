# AerialScout

**Zero-build, 100% in-browser CLIP Vision AI lead finder for detecting house listings missing aerial drone photography.**

Live site: **https://landrcy.github.io/aerialscout/**

## Features

- **100% Client-Side CLIP Vision AI (No AI API Key):** Runs [`@huggingface/transformers@3.3.3`](https://www.npmjs.com/package/@huggingface/transformers) (`Xenova/clip-vit-base-patch32` via `zero-shot-image-classification`) inside a Module Web Worker (`js/classifier.worker.js`), aggregating 6 tailored prompts into 4 probability buckets (`Aerial`, `Ground`, `Interior`, `Map/Plan`).
- **Area Search + Multiple Data Sources:**
  - **Built-in Demo Mode:** 6 realistic local listings (4 ground-only leads + 2 aerial homes) using bundled sample photos in `samples/`.
  - **RapidAPI Real Estate** (`real-time-real-estate-data.p.rapidapi.com`).
  - **SimplyRETS MLS API** (defaults to public sandbox `simplyrets` / `simplyrets`).
  - **Custom JSON Endpoint** with `{location}`, `{minPrice}`, and `{limit}` placeholders.
- **Zero-API-Key Workflows:**
  - **Drop Photos / Folders:** Drag & drop individual photos or select multiple property folders (`webkitdirectory`) so each subfolder becomes its own listing card and auto-scans locally.
  - **Import CSV / JSON:** Paste or upload exported MLS, Redfin, or Zillow CSV/JSON files with pipe-delimited `photos` (`url1|url2`) plus a one-click Sample Template.
- **Lead Management & Pitch Workflow:**
  - KPI summary cards & status filter pills (`All`, `No Aerials (Leads)`, `Has Aerials`, `Unscanned`).
  - Live **Aerial Threshold** slider (`35%–85%`, default `55%`) that recalculates lead verdicts instantly without re-running CLIP.
  - **Photo Audit & Outreach Modal:** Per-photo 4-bucket probability bars, manual `Mark Aerial` / `Mark Ground` overrides, editable tailored drone pitch with Copy and `mailto:` link, and **Export Leads CSV**.

## Optional Cloudflare Worker CORS & Image Proxy

Static GitHub Pages sites cannot directly read pixels from CORS-restricted MLS photo CDNs. Deploy the included single-file worker at `cloudflare-worker/worker.js` to Cloudflare Workers, then paste its `https://...workers.dev` URL into **Data Source Settings**:

- `GET /health` — Health & CORS check
- `GET|POST /proxy?url=...` — CORS-enabled API proxy (forwards safe auth headers)
- `GET /image?url=...` — CORS-enabled image proxy for in-browser CLIP inference

## Local Development

No build step or dependencies required — serve the directory with any static HTTP server:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
