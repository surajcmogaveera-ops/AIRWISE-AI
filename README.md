# AIRWISE AI

AI-powered environmental intelligence platform for **Bengaluru, Karnataka, India** — combining validated India CPCB National AQI calculations, model-based weather context, historical analytics, leakage-safe walk-forward ML forecasting, pollution-aware corridor routing, interactive Three.js 3D visualization, ESP32 IoT sensor ingestion, and a tool-grounded Gemini assistant.

## Core Modules

1. **Overview (`src/components/OverviewView.tsx`)**
   - **Live CPCB NAQI Engine (`src/shared/cpcbAqi.ts`):** Station-specific AQI computed from 24h (`PM2.5`, `PM10`, `NO₂`, `SO₂`, min 16h valid) and 8h (`CO`, `O₃`, min 6h valid) averaging windows. Requires at least 3 valid pollutant sub-indices including `PM2.5` or `PM10`; otherwise withholds AQI (`insufficient_data`). Dominant pollutant is selected strictly by highest valid sub-index.
   - **Meteorological Context (`server/providers.ts`):** Live Open-Meteo model-based current weather (`temperature`, `relative_humidity`, `wind_speed`, `wind_direction`, `precipitation`, `surface_pressure`) with a 10-minute cache, stale fallback, and CC BY 4.0 attribution.
   - **3D Bengaluru Atmospheric Twin (`src/components/Atmospheric3DView.tsx`):** Interactive Three.js WebGL scene featuring 9-part procedural CAAQMS monitoring masts, wind-advected aerosol particulate plumes, Outer Ring Road geometry, and a full-screen toggle.
   - **Ingestion Provenance (`server/store.ts`):** Tracks `lastAttemptAt` independently from `lastSuccessAt` across all data pipelines.

2. **Real-Time Analytics (`src/components/RealTimeAnalyticsView.tsx`, `src/components/RoutesView.tsx`)**
   - **Multi-Pollutant Hourly Trends:** Interactive crosshair charts across `24h`, `72h`, and `168h` windows with data completeness and missing-hour audits.
   - **Station-to-Station Matrix:** Compares all 8 Bengaluru monitoring stations independently without cross-station mixing.
   - **Corridor Route Exposure (`server/routesIntelligence.ts`):** Segments OSRM driving routes (with waypoint fallback) and computes Inverse-Distance-Weighted (IDW) exposure scores, 3.5 km station spatial coverage %, and uncertainty levels.

3. **Machine Learning Models (`src/components/MachineLearningView.tsx`, `server/mlForecast.ts`)**
   - **Walk-Forward Temporal Validation:** Evaluates **Persistence Baseline**, **Ridge Autoregressive (ARX)**, and **Diurnal-ARX Hybrid Ensemble** on a held-out temporal split (`MAE`, `RMSE`, `R²`) with zero future data leakage.
   - **24-Hour Projections:** Generates hourly `PM2.5`, `PM10`, and projected AQI trajectories with 90% empirical prediction intervals.

4. **Indoor & IoT AI Assistant (`src/components/IndoorIoTAssistantView.tsx`, `server/assistant.ts`)**
   - **Grounded Environmental Assistant:** Server-side Gemini (`gemini-4-hydrogen` via `@google/genai`) wired with backend function-calling tools (`get_station_air_quality`, `get_weather_context`, `get_ml_forecast`, `compare_routes_exposure`, `get_indoor_iot_status`, `get_ingestion_health`) and expandable tool-call provenance traces.
   - **ESP32 IoT Registry & Ingestion:** Registers hardware nodes (`ESP32 + PMS5003 + BME280 + SCD40`), issues one-time bearer tokens hashed with SHA-256 on the server, validates incoming sensor packets (`POST /api/v1/iot/ingest`), compares indoor vs. nearest outdoor station levels, and includes an interactive 3D exploded hardware pod viewer.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Three.js, Lucide Icons
- **Backend:** Node.js (`tsx`), Express (`server.ts`), `@google/genai`
- **Data Providers:** Open-Meteo Forecast & CAMS Air Quality APIs, OSRM Routing API
- **Persistence:** Atomic JSON store (`.data/airwise-store.json`) for ingestion status, weather snapshots, and IoT device/reading records

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (copy .env.example -> .env)
cp .env.example .env

# 3. Run full-stack development server (port 3000)
npm run dev
```

### Available Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite middleware dev server on port `3000` |
| `npm run build` | Builds frontend production bundle into `dist/` |
| `npm run lint` | Runs TypeScript typecheck (`tsc --noEmit`) |
| `npm start` | Starts production server (`node server.ts`) |

## Environment Variables

See `.env.example`:

- `GEMINI_API_KEY`: Server-side API key for the grounded Gemini assistant.
- `APP_URL`: Application URL injected at runtime.
- `OPEN_METEO_USAGE`: `"non-commercial"` or `"commercial"`.
- `OPEN_METEO_API_KEY`: Required only when `OPEN_METEO_USAGE="commercial"`.
- `OPENAQ_API_KEY`: Optional key for OpenAQ v3 queries.

## Key API Endpoints

- `GET /api/v1/health` — Service health & configuration flags
- `GET /api/v1/ingestion/status` — Latest attempt vs. last success status per source
- `GET /api/v1/stations?include_summary=true` — Bengaluru station registry & live summaries
- `GET /api/v1/air-quality/current?station_id=...` — Station-specific CPCB NAQI & sub-indices
- `GET /api/v1/air-quality/history?station_id=...&hours=72` — Hourly series & completeness
- `GET /api/v1/weather/current?station_id=...` — Model-based Open-Meteo current weather
- `GET /api/v1/weather/history?station_id=...` — Persisted model-weather snapshots
- `GET /api/v1/forecast?station_id=...` — Walk-forward ML benchmark & 24h forecast
- `GET /api/v1/routes/compare?origin=...&destination=...` — Spatial corridor exposure comparison
- `GET /api/v1/iot/devices` & `POST /api/v1/iot/devices` — ESP32 device registry
- `POST /api/v1/iot/ingest` — Token-authenticated (`x-device-token`) sensor telemetry ingestion
- `POST /api/v1/assistant/chat` — Tool-grounded Gemini environmental Q&A
