import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { buildStationAirQualityPayload, runGroundedAssistantChat } from './server/assistant.ts';
import { runStationForecast } from './server/mlForecast.ts';
import { getStationHourlyAirQuality, getStationWeather } from './server/providers.ts';
import { BENGALURU_CORRIDOR_HUBS, compareBengaluruRoutes } from './server/routesIntelligence.ts';
import { BENGALURU_STATIONS, findStationById } from './server/stations.ts';
import {
  authenticateIoTDevice,
  createIoTDevice,
  getIngestionStatuses,
  getIoTDeviceReadings,
  getIoTDeviceRecord,
  getWeatherHistory,
  listIoTDevices,
  recordIngestionAttempt,
  saveIoTReading,
} from './server/store.ts';
import type { AirQualityHistoryResponse } from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);

function isValidNumber(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Health & P0 Ingestion Status
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'airwise-ai-api',
      timestamp: new Date().toISOString(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      openMeteoUsageTier: (process.env.OPEN_METEO_USAGE || 'non-commercial').toLowerCase(),
    });
  });

  app.get('/api/v1/ingestion/status', (_req, res) => {
    res.json({
      statuses: getIngestionStatuses(),
      checkedAt: new Date().toISOString(),
    });
  });

  // 2. Monitoring Stations Registry
  app.get('/api/v1/stations', async (req, res) => {
    const includeSummary = req.query.include_summary === 'true';
    if (!includeSummary) {
      res.json({ stations: BENGALURU_STATIONS });
      return;
    }

    const summaries = await Promise.all(
      BENGALURU_STATIONS.map(async (station) => {
        const [aq, weather] = await Promise.all([
          buildStationAirQualityPayload(station.id),
          getStationWeather(station),
        ]);
        return {
          station,
          aqi: aq.aqi,
          category: aq.category,
          dominantPollutant: aq.dominantPollutant,
          measurementTimestamp: aq.measurementTimestamp,
          calculationStatus: aq.calculationStatus,
          pm25: aq.subIndices.find((s) => s.pollutant === 'PM2.5')?.latestConcentration ?? null,
          pm10: aq.subIndices.find((s) => s.pollutant === 'PM10')?.latestConcentration ?? null,
          no2: aq.subIndices.find((s) => s.pollutant === 'NO2')?.latestConcentration ?? null,
          temperatureC: weather.temperatureC,
          windSpeedKmh: weather.windSpeedKmh,
          windDirectionDeg: weather.windDirectionDeg,
        };
      }),
    );

    res.json({ stations: BENGALURU_STATIONS, summaries });
  });

  // 3. P1: Station-specific CPCB Air Quality Current (never combines stations)
  app.get('/api/v1/air-quality/current', async (req, res) => {
    const stationId = typeof req.query.station_id === 'string' ? req.query.station_id.trim() : '';
    if (!stationId) {
      res.status(400).json({
        calculationStatus: 'station_id_required',
        station: null,
        aqi: null,
        category: 'Unavailable',
        dominantPollutant: null,
        dominantSubIndex: null,
        dominantReason: null,
        subIndices: [],
        validPollutantCount: 0,
        completenessPercent: 0,
        measurementTimestamp: null,
        retrievedAt: new Date().toISOString(),
        freshnessMinutes: null,
        isStale: false,
        provider: 'Open-Meteo CAMS Air Quality',
        attribution: 'Copernicus Atmosphere Monitoring Service (CAMS) via Open-Meteo (CC BY 4.0)',
        dataClassification: 'copernicus_cams_reanalysis',
        methodologyNote: 'station_id parameter is required; multi-station readings are never merged.',
        precautions: [],
        error: 'station_id_required',
      });
      return;
    }

    const station = findStationById(stationId);
    if (!station) {
      res.status(404).json({ error: `Unknown station_id: ${stationId}` });
      return;
    }

    const payload = await buildStationAirQualityPayload(station.id);
    res.json(payload);
  });

  // 4. Historical Air Quality Series & Completeness
  app.get('/api/v1/air-quality/history', async (req, res) => {
    const stationId = typeof req.query.station_id === 'string' ? req.query.station_id.trim() : '';
    const station = findStationById(stationId);
    if (!station) {
      res.status(400).json({ error: 'Valid station_id is required.' });
      return;
    }

    const rawHours = Number(req.query.hours || 72);
    const hours = Number.isFinite(rawHours) ? Math.min(168, Math.max(12, Math.round(rawHours))) : 72;

    const aq = await getStationHourlyAirQuality(station);
    const slice = aq.hourly.slice(-hours);
    const validCount = slice.filter((p) => p.pm25 !== null && p.pm10 !== null).length;

    const response: AirQualityHistoryResponse = {
      station,
      hoursRequested: hours,
      hoursAvailable: slice.length,
      completenessPercent: slice.length > 0 ? Math.round((validCount / slice.length) * 100) : 0,
      missingHours: Math.max(0, hours - validCount),
      dataClassification: 'copernicus_cams_reanalysis',
      provider: aq.provider,
      attribution: aq.attribution,
      retrievedAt: aq.retrievedAt,
      points: slice,
    };
    res.json(response);
  });

  // 5. P2: Open-Meteo Weather Current & History (Model-based current weather)
  app.get('/api/v1/weather/current', async (req, res) => {
    const stationId = typeof req.query.station_id === 'string' ? req.query.station_id.trim() : '';
    const station = findStationById(stationId);
    if (!station) {
      res.status(400).json({ error: 'Valid station_id is required.' });
      return;
    }
    const payload = await getStationWeather(station);
    res.json(payload);
  });

  app.get('/api/v1/weather/history', (req, res) => {
    const stationId = typeof req.query.station_id === 'string' ? req.query.station_id.trim() : '';
    const station = findStationById(stationId);
    if (!station) {
      res.status(400).json({ error: 'Valid station_id is required.' });
      return;
    }
    res.json({
      station,
      dataClassification: 'model_current_weather',
      note: 'Persisted model-current weather snapshots captured at query time (no historical archive backfill).',
      snapshots: getWeatherHistory(station.id),
    });
  });

  // 6. P4: Walk-Forward ML Forecasting Engine
  app.get('/api/v1/forecast', async (req, res) => {
    const stationId = typeof req.query.station_id === 'string' ? req.query.station_id.trim() : '';
    const station = findStationById(stationId);
    if (!station) {
      res.status(400).json({ error: 'Valid station_id is required.' });
      return;
    }
    const forecast = await runStationForecast(station);
    res.json(forecast);
  });

  // 7. Module F: Pollution-Aware Route Intelligence
  app.get('/api/v1/routes/hubs', (_req, res) => {
    res.json({ hubs: BENGALURU_CORRIDOR_HUBS });
  });

  app.get('/api/v1/routes/compare', async (req, res) => {
    const origin = typeof req.query.origin === 'string' ? req.query.origin : 'koramangala';
    const destination = typeof req.query.destination === 'string' ? req.query.destination : 'whitefield';
    if (origin === destination) {
      res.status(400).json({ error: 'Origin and destination must be different corridors.' });
      return;
    }
    const comparison = await compareBengaluruRoutes(origin, destination);
    res.json(comparison);
  });

  // 8. Modules G & H: Indoor Air Quality & ESP32 IoT Sensor Integration
  app.get('/api/v1/iot/devices', (_req, res) => {
    res.json({ devices: listIoTDevices() });
  });

  app.post('/api/v1/iot/devices', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const roomLabel = typeof body.roomLabel === 'string' ? body.roomLabel.trim() : '';
    const hardwareProfile =
      typeof body.hardwareProfile === 'string' && body.hardwareProfile.trim()
        ? body.hardwareProfile.trim()
        : 'ESP32 + PMS5003 + BME280 + SCD40';
    const nearestStationId =
      typeof body.nearestStationId === 'string' && findStationById(body.nearestStationId)
        ? body.nearestStationId
        : BENGALURU_STATIONS[0].id;
    const calibrationOffsetPm25 =
      typeof body.calibrationOffsetPm25 === 'number' && Number.isFinite(body.calibrationOffsetPm25)
        ? Math.max(-50, Math.min(50, body.calibrationOffsetPm25))
        : 0;
    const firmwareVersion =
      typeof body.firmwareVersion === 'string' && body.firmwareVersion.trim()
        ? body.firmwareVersion.trim()
        : 'v1.2.0-esp32';

    if (!name || name.length < 2 || !roomLabel) {
      res.status(400).json({ error: 'Device name and roomLabel are required.' });
      return;
    }

    const created = createIoTDevice({
      name,
      roomLabel,
      hardwareProfile,
      nearestStationId,
      calibrationOffsetPm25,
      firmwareVersion,
    });

    res.status(201).json(created);
  });

  app.get('/api/v1/iot/devices/:id/readings', (req, res) => {
    const rec = getIoTDeviceRecord(req.params.id);
    if (!rec) {
      res.status(404).json({ error: 'Device not found.' });
      return;
    }
    res.json({
      deviceId: rec.id,
      readings: getIoTDeviceReadings(rec.id, 72),
    });
  });

  // Authenticated hardware ingestion endpoint (requires x-device-token header)
  app.post('/api/v1/iot/ingest', (req, res) => {
    const token = req.header('x-device-token') || '';
    const body = (req.body ?? {}) as Record<string, unknown>;
    const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';

    if (!deviceId || !token) {
      recordIngestionAttempt('iot_ingestion', {
        success: false,
        error: 'Missing deviceId or x-device-token header',
      });
      res.status(401).json({ error: 'deviceId and x-device-token header are required.' });
      return;
    }

    const device = authenticateIoTDevice(deviceId, token);
    if (!device) {
      recordIngestionAttempt('iot_ingestion', {
        success: false,
        error: `Authentication failed for ${deviceId}`,
      });
      res.status(403).json({ error: 'Invalid device credentials.' });
      return;
    }

    const pm25Raw = body.pm25;
    if (!isValidNumber(pm25Raw, 0, 1500)) {
      res.status(400).json({ error: 'Valid pm25 concentration (0..1500 ug/m3) is required.' });
      return;
    }

    const timestampRaw = typeof body.timestamp === 'string' ? body.timestamp : new Date().toISOString();
    const parsedTs = new Date(timestampRaw);
    if (Number.isNaN(parsedTs.getTime())) {
      res.status(400).json({ error: 'Invalid ISO-8601 timestamp.' });
      return;
    }

    const pm25Calibrated = Number(
      Math.max(0, pm25Raw + device.calibrationOffsetPm25).toFixed(1),
    );
    const pm10 = isValidNumber(body.pm10, 0, 2000) ? Number(body.pm10.toFixed(1)) : null;
    const temperatureC = isValidNumber(body.temperatureC, -10, 65)
      ? Number(body.temperatureC.toFixed(1))
      : null;
    const humidityPct = isValidNumber(body.humidityPct, 0, 100)
      ? Number(body.humidityPct.toFixed(1))
      : null;
    const co2Ppm = isValidNumber(body.co2Ppm, 300, 10000) ? Math.round(body.co2Ppm) : null;

    const saved = saveIoTReading({
      deviceId: device.id,
      timestamp: parsedTs.toISOString(),
      pm25: pm25Calibrated,
      pm10,
      temperatureC,
      humidityPct,
      co2Ppm,
      calibrationMode:
        device.calibrationOffsetPm25 !== 0 ? 'linear_offset_calibrated' : 'raw_uncalibrated',
      dataClassification: 'uncalibrated_iot_sensor',
    });

    res.status(201).json({ reading: saved });
  });

  // 9. P5: Grounded Gemini Environmental AI Assistant
  app.post('/api/v1/assistant/chat', async (req, res) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const activeStationId =
        typeof body.activeStationId === 'string' && findStationById(body.activeStationId)
          ? body.activeStationId
          : BENGALURU_STATIONS[0].id;
      const historyRaw = Array.isArray(body.history) ? body.history : [];
      const history = historyRaw
        .filter(
          (item): item is { role: 'user' | 'model'; text: string } =>
            Boolean(item) &&
            (item.role === 'user' || item.role === 'model') &&
            typeof item.text === 'string',
        )
        .slice(-10);

      if (!message) {
        res.status(400).json({ error: 'Prompt message is required.' });
        return;
      }

      const result = await runGroundedAssistantChat({
        message,
        history,
        activeStationId,
      });

      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      const statusCode = msg.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(statusCode).json({ error: msg });
    }
  });

  // Vite Dev Middleware vs Static Production Dist
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist'));
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AIRWISE AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
