🌍 AIRWISE-AI

AI-Powered Environmental Intelligence & Air Quality Monitoring Platform

AIRWISE-AI is an AI-powered environmental intelligence platform focused on Bengaluru, Karnataka, India. It combines validated CPCB National Air Quality Index (NAQI) calculations, real-time environmental monitoring, weather analytics, historical pollution trends, machine learning-based AQI forecasting, pollution-aware route intelligence, 3D atmospheric visualization, ESP32-based IoT monitoring, and a tool-grounded Google Gemini AI assistant.

The platform transforms complex environmental datasets into understandable insights through interactive dashboards, predictive analytics, spatial intelligence, and explainable AI.

---

🚀 Project Overview

Air pollution is one of the major environmental challenges affecting urban populations. Traditional air quality platforms often display pollution readings without providing sufficient historical context, predictive insights, spatial comparisons, or actionable environmental intelligence.

AIRWISE-AI addresses these limitations through an integrated platform that connects environmental data, machine learning, geospatial analytics, IoT infrastructure, and generative AI.

The platform is designed to help users:

- Monitor air quality across Bengaluru monitoring stations.
- Understand pollutant concentrations and dominant pollutants.
- Analyze historical air quality trends.
- Explore 24-hour machine learning-based pollution projections.
- Compare pollution exposure across travel corridors.
- Understand environmental conditions through 3D visualization.
- Monitor indoor environmental conditions using IoT devices.
- Interact with an AI assistant grounded in actual platform data.

---

✨ Core Features

1. 🌐 Environmental Intelligence Dashboard

A centralized environmental monitoring interface providing:

- Station-specific air quality monitoring.
- CPCB National AQI calculations.
- PM2.5 and PM10 concentrations.
- NO₂, SO₂, CO and O₃ pollutant information.
- Dominant pollutant identification.
- Environmental weather context.
- Data ingestion and source health monitoring.
- Data freshness and provenance indicators.

CPCB AQI Calculation Engine

The platform implements an India-specific National Air Quality Index calculation engine.

Key capabilities:

- 24-hour averaging for PM2.5, PM10, NO₂ and SO₂.
- 8-hour averaging for CO and O₃.
- Minimum valid-hour requirements for pollutant calculations.
- At least three valid pollutant sub-indices, including PM2.5 or PM10.
- Identification of the dominant pollutant using the highest valid sub-index.
- Explicit handling of insufficient data rather than generating misleading AQI values.

Implementation: "src/shared/cpcbAqi.ts"

2. 🌤️ Weather Intelligence

Integrated Open-Meteo weather data provides environmental context alongside air quality measurements.

Weather parameters include:

- Temperature
- Relative humidity
- Wind speed
- Wind direction
- Precipitation
- Surface pressure

Additional capabilities:

- Server-side weather integration.
- 10-minute caching.
- Stale-data fallback.
- Data freshness tracking.
- Source attribution.

Important: Open-Meteo current weather values represent model-based weather output, not direct ground-station observations.

Implementation: "server/providers.ts"

3. 🌆 Interactive 3D Bengaluru Atmospheric Twin

AIRWISE-AI includes an interactive Three.js-powered 3D environmental visualization.

Features include:

- Procedurally generated 3D CAAQMS monitoring masts.
- Atmospheric particulate plume visualization.
- Wind-advected particle movement.
- Outer Ring Road geometry.
- Interactive WebGL environment.
- Full-screen visualization mode.

The visualization provides an immersive representation of the environmental monitoring environment.

Implementation: "src/components/Atmospheric3DView.tsx"

4. 📊 Real-Time Environmental Analytics

Advanced analytics for understanding pollution patterns across monitoring stations.

Features include:

- Multi-pollutant hourly trend analysis.
- Interactive time-series charts.
- 24-hour analysis.
- 72-hour analysis.
- 168-hour analysis.
- Data completeness monitoring.
- Missing-hour audits.
- Station-to-station comparison.
- Independent analysis of all eight Bengaluru monitoring stations.

The platform maintains station-specific data instead of incorrectly mixing readings across different monitoring locations.

Implementations:

- "src/components/RealTimeAnalyticsView.tsx"
- "src/components/RoutesView.tsx"

5. 🤖 Machine Learning-Based AQI Forecasting

AIRWISE-AI incorporates temporal machine learning models to analyze and forecast pollution trends.

Implemented models:

Persistence Baseline

- Establishes a baseline using the most recent observed pollution values.

Ridge Autoregressive (ARX)

- Uses autoregressive environmental features.
- Applies Ridge regression for prediction.

Diurnal-ARX Hybrid Ensemble

- Combines autoregressive forecasting with diurnal patterns.

Model Evaluation

The platform evaluates models using:

- Mean Absolute Error (MAE)
- Root Mean Squared Error (RMSE)
- R² Score

Walk-Forward Temporal Validation

The evaluation framework uses chronological data splitting to prevent future information from leaking into historical model evaluation.

24-Hour Forecasting

The platform generates:

- Hourly PM2.5 projections.
- Hourly PM10 projections.
- Projected AQI trajectories.
- 90% empirical prediction intervals.

Implementation:

- "src/components/MachineLearningView.tsx"
- "server/mlForecast.ts"

6. 🗺️ Pollution-Aware Route Intelligence

AIRWISE-AI incorporates geospatial analysis to compare pollution exposure across travel corridors.

Features:

- Origin and destination-based route comparison.
- OSRM driving route integration.
- Waypoint-based fallback routing.
- Route segmentation.
- Monitoring-station spatial analysis.
- Inverse Distance Weighting (IDW) exposure scoring.
- 3.5 km station spatial coverage calculations.
- Exposure uncertainty estimation.

The system uses nearby monitoring-station information to estimate pollution exposure along different route segments.

Implementation: "server/routesIntelligence.ts"

7. 🧠 Grounded Gemini AI Environmental Assistant

AIRWISE-AI integrates Google Gemini through the "@google/genai" SDK.

Rather than relying exclusively on general model knowledge, the assistant uses backend function-calling tools to retrieve actual platform information.

Available AI Tools

Tool| Purpose
"get_station_air_quality"| Retrieve station-specific air quality information
"get_weather_context"| Retrieve current weather context
"get_ml_forecast"| Retrieve machine learning forecasts
"compare_routes_exposure"| Compare pollution exposure across routes
"get_indoor_iot_status"| Retrieve indoor IoT monitoring information
"get_ingestion_health"| Inspect environmental data ingestion health

Additional capabilities:

- Server-side Gemini integration.
- Tool-based environmental information retrieval.
- Context-aware environmental questions.
- Expandable tool-call provenance traces.
- Responses grounded in backend data.

Implementation: "server/assistant.ts"

8. 📡 ESP32-Based IoT Environmental Monitoring

AIRWISE-AI includes an IoT device registry and sensor telemetry ingestion system.

Supported Hardware Configuration

- ESP32 microcontroller.
- PMS5003 particulate matter sensor.
- BME280 environmental sensor.
- SCD40 CO₂ sensor.

IoT Features

- Hardware device registration.
- One-time device bearer token generation.
- SHA-256 token hashing on the server.
- Token-authenticated sensor ingestion.
- Incoming telemetry validation.
- Indoor versus nearest outdoor station comparisons.
- Device and sensor reading persistence.
- Interactive 3D exploded hardware pod visualization.

IoT API

"POST /api/v1/iot/ingest"

Device authentication uses the "x-device-token" request header.

Implementation: "src/components/IndoorIoTAssistantView.tsx"

9. 🔍 Data Provenance & Reliability Monitoring

Environmental data reliability is essential for meaningful environmental intelligence.

AIRWISE-AI tracks:

- Latest ingestion attempt timestamps.
- Last successful ingestion timestamps.
- Environmental data source health.
- Weather provider status.
- Data freshness.
- Persisted weather snapshots.
- IoT device and reading records.

The system distinguishes between the latest ingestion attempt and the last successful ingestion.

Implementation: "server/store.ts"

---

🏗️ System Architecture

AIRWISE-AI follows a full-stack architecture connecting environmental data providers, backend processing, machine learning, IoT ingestion, and AI-powered intelligence.

                 AIRWISE-AI
                      |
          +-----------+-----------+
          |                       |
      FRONTEND                 BACKEND
          |                       |
     React + Vite             Express + Node.js
     TypeScript               TypeScript / tsx
     Tailwind CSS                  |
          |              +--------+---------+
          |              |        |         |
          |           Providers  ML       Assistant
          |              |        |         |
          |              |        |       Gemini
          |              |        |         |
          |              |        |     Function Tools
          |              |
          |       Environmental Data
          |              |
          |       +------+------+
          |       |             |
          |    Open-Meteo      CAMS
          |       |
          |       +------ OSRM Routing
          |
     +----+-------------------------+
     |             |                |
   AQI         Analytics         Forecasts
     |             |                |
   CPCB        Historical       Walk-Forward
   Engine      Trends           ML Models
     |
     +-----------------------------+
                   |
             IoT Integration
                   |
            ESP32 Sensor Nodes
                   |
             Indoor Monitoring
                   |
             Environmental
              Intelligence

---

🛠️ Technology Stack

Frontend

- React 19
- TypeScript
- Vite
- Tailwind CSS v4
- Three.js
- Lucide Icons

Backend

- Node.js
- Express
- TypeScript
- tsx
- Google GenAI SDK

Artificial Intelligence & Machine Learning

- Google Gemini
- Ridge Regression
- Autoregressive Forecasting
- Diurnal-ARX Hybrid Ensemble
- Walk-Forward Validation
- Statistical Model Evaluation

Environmental Data Sources

- Open-Meteo Forecast API
- Open-Meteo Air Quality API
- CAMS Air Quality Data
- Open-Meteo historical/model data integrations

Geospatial Intelligence

- OSRM Routing API
- Inverse Distance Weighting (IDW)
- Spatial Coverage Analysis

3D Visualization

- Three.js
- WebGL
- Procedural 3D Geometry

IoT Hardware

- ESP32
- PMS5003
- BME280
- SCD40

Data Persistence

- Atomic JSON Store
- ".data/airwise-store.json"

---

📁 Project Structure

AIRWISE-AI/
│
├── src/
│   ├── components/
│   │   ├── OverviewView.tsx
│   │   ├── Atmospheric3DView.tsx
│   │   ├── RealTimeAnalyticsView.tsx
│   │   ├── RoutesView.tsx
│   │   ├── MachineLearningView.tsx
│   │   └── IndoorIoTAssistantView.tsx
│   │
│   └── shared/
│       └── cpcbAqi.ts
│
├── server/
│   ├── providers.ts
│   ├── store.ts
│   ├── routesIntelligence.ts
│   ├── mlForecast.ts
│   └── assistant.ts
│
├── .data/
│   └── airwise-store.json
│
├── server.ts
├── package.json
├── .env.example
└── README.md

---

⚙️ Installation & Setup

Prerequisites

- Node.js
- npm
- Google Gemini API key for the AI assistant

1. Clone the Repository

git clone https://github.com/surajcmogaveera-ops/AIRWISE-AI.git

2. Navigate to the Project

cd AIRWISE-AI

3. Install Dependencies

npm install

4. Configure Environment Variables

Copy the example environment file:

cp .env.example .env

Configure the required variables:

GEMINI_API_KEY=your_gemini_api_key

APP_URL=http://localhost:3000

OPEN_METEO_USAGE=non-commercial

OPEN_METEO_API_KEY=

OPENAQ_API_KEY=

Environment variable details:

Variable| Description
"GEMINI_API_KEY"| Server-side Google Gemini API key
"APP_URL"| Application URL
"OPEN_METEO_USAGE"| Open-Meteo usage mode
"OPEN_METEO_API_KEY"| Required for commercial Open-Meteo usage
"OPENAQ_API_KEY"| Optional OpenAQ API key

Never commit API keys or other secrets to GitHub.

5. Start Development Server

npm run dev

Open:

http://localhost:3000

---

📜 Available Commands

Command| Description
"npm install"| Install project dependencies
"npm run dev"| Start full-stack development server
"npm run build"| Build production frontend bundle
"npm run lint"| Run TypeScript type checking
"npm start"| Start production server

---

🔌 API Endpoints

System Health

Method| Endpoint| Description
GET| "/api/v1/health"| Service health and configuration

Environmental Data

Method| Endpoint| Description
GET| "/api/v1/ingestion/status"| Data ingestion health
GET| "/api/v1/stations?include_summary=true"| Monitoring station registry
GET| "/api/v1/air-quality/current?station_id=..."| Current station AQI
GET| "/api/v1/air-quality/history?station_id=...&hours=72"| Historical air quality
GET| "/api/v1/weather/current?station_id=..."| Current model-based weather
GET| "/api/v1/weather/history?station_id=..."| Persisted weather history

Machine Learning

Method| Endpoint| Description
GET| "/api/v1/forecast?station_id=..."| Forecast and model evaluation

Route Intelligence

Method| Endpoint| Description
GET| "/api/v1/routes/compare?origin=...&destination=..."| Route exposure comparison

IoT Integration

Method| Endpoint| Description
GET| "/api/v1/iot/devices"| Retrieve registered devices
POST| "/api/v1/iot/devices"| Register an IoT device
POST| "/api/v1/iot/ingest"| Ingest sensor telemetry

AI Assistant

Method| Endpoint| Description
POST| "/api/v1/assistant/chat"| Tool-grounded Gemini environmental Q&A

---

🎯 Project Objectives

1. Build an integrated environmental intelligence platform.
2. Implement scientifically structured CPCB AQI calculations.
3. Combine air quality and meteorological information.
4. Develop leakage-safe temporal forecasting systems.
5. Introduce spatial pollution exposure analysis.
6. Create interactive 3D atmospheric visualization.
7. Integrate IoT-based indoor environmental monitoring.
8. Develop a grounded AI assistant for environmental intelligence.
9. Improve data transparency through provenance and ingestion monitoring.

---

🔮 Future Scope

Potential future development areas include:

- Expanded real-time monitoring station coverage.
- Additional official ground-station integrations.
- Advanced hybrid machine learning forecasting.
- More comprehensive spatial interpolation.
- Additional IoT hardware integrations.
- Historical environmental correlation analysis.
- Advanced pollution source attribution.
- Environmental anomaly detection.
- Mobile environmental monitoring application.
- Multilingual AI environmental assistance.
- Personalized environmental notifications.
- Improved model uncertainty calibration.

These are potential extensions and should not be interpreted as currently implemented features.

---

⚠️ Data & Scientific Limitations

AIRWISE-AI is an environmental intelligence and decision-support platform.

- Model-based weather data must not be confused with direct ground observations.
- Monitoring-station readings represent their respective station locations.
- Route exposure values are spatial estimates, not direct measurements at every road segment.
- Machine learning forecasts are estimates and are subject to uncertainty.
- Prediction intervals do not guarantee that actual values will fall within them.
- 3D atmospheric visualizations are representations, not direct atmospheric measurements.
- AI-generated responses should not replace official environmental advisories or professional medical guidance.

Data provenance, uncertainty, and source attribution are important considerations throughout the platform.

---

👨‍💻 Author

Suraj C. Mogaveera

AI/ML & Full-Stack Developer | Environmental Intelligence | Machine Learning | Generative AI

GitHub: https://github.com/surajcmogaveera-ops

Project Repository: https://github.com/surajcmogaveera-ops/AIRWISE-AI

---

📄 License

A license has not been specified in this README. Refer to the repository's license file for applicable usage and distribution terms.

---

<p align="center">
  <b>🌍 AIRWISE-AI — Turning Environmental Data Into Environmental Intelligence.</b>
  <br/>
  <i>Monitor. Understand. Predict. Act.</i>
</p>