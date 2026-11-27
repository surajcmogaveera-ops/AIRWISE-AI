import { computeSingleSubIndex } from '../src/shared/cpcbAqi.ts';
import type {
  HourlyAirQualityPoint,
  MonitoringStation,
  WeatherCurrentResponse,
} from '../src/shared/types.ts';
import {
  airQualityCache,
  appendWeatherSnapshot,
  recordIngestionAttempt,
  weatherCache,
} from './store.ts';

const WEATHER_TTL_MS = 10 * 60 * 1000; // 10-minute cache per P2 specification
const AIR_QUALITY_TTL_MS = 15 * 60 * 1000; // 15-minute cache for hourly CAMS updates

function getOpenMeteoConfig(): {
  usageTier: 'non-commercial' | 'commercial';
  weatherHost: string;
  airQualityHost: string;
  apiKeyParam: string;
} {
  const usageRaw = (process.env.OPEN_METEO_USAGE || 'non-commercial').trim().toLowerCase();
  const usageTier = usageRaw === 'commercial' ? 'commercial' : 'non-commercial';
  const apiKey = (process.env.OPEN_METEO_API_KEY || '').trim();

  if (usageTier === 'commercial' && apiKey) {
    return {
      usageTier,
      weatherHost: 'https://customer-api.open-meteo.com',
      airQualityHost: 'https://customer-air-quality-api.open-meteo.com',
      apiKeyParam: `&apikey=${encodeURIComponent(apiKey)}`,
    };
  }
  return {
    usageTier: 'non-commercial',
    weatherHost: 'https://api.open-meteo.com',
    airQualityHost: 'https://air-quality-api.open-meteo.com',
    apiKeyParam: '',
  };
}

function summarizeWmoWeatherCode(code: number | null): string {
  if (code === null) return 'Conditions unavailable';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return code === 1 ? 'Mainly clear' : code === 2 ? 'Partly cloudy' : 'Overcast';
  if (code === 45 || code === 48) return 'Fog or mist';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return `WMO code ${code}`;
}

function validateNumberInRange(val: unknown, min: number, max: number): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < min || val > max) return null;
  return val;
}

export async function getStationWeather(station: MonitoringStation): Promise<WeatherCurrentResponse> {
  const cached = weatherCache.get(station.id);
  const nowMs = Date.now();
  if (cached && nowMs - cached.fetchedAtMs < WEATHER_TTL_MS) {
    const freshnessMin = Math.max(
      0,
      Math.round((nowMs - new Date(cached.payload.retrievedAt).getTime()) / 60000),
    );
    return {
      ...cached.payload,
      cacheHit: true,
      isStale: false,
      freshnessMinutes: freshnessMin,
    };
  }

  const cfg = getOpenMeteoConfig();
  const url = `${cfg.weatherHost}/v1/forecast?latitude=${station.latitude}&longitude=${station.longitude}&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,surface_pressure,wind_speed_10m,wind_direction_10m&timezone=Asia%2FKolkata${cfg.apiKeyParam}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`Open-Meteo Weather HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      current?: Record<string, unknown>;
      current_units?: Record<string, string>;
    };

    if (!json.current || typeof json.current.time !== 'string') {
      throw new Error('Open-Meteo weather response missing current payload or timestamp');
    }

    const retrievedAt = new Date().toISOString();
    const c = json.current;
    const temperatureC = validateNumberInRange(c.temperature_2m, -20, 60);
    const relativeHumidityPct = validateNumberInRange(c.relative_humidity_2m, 0, 100);
    const windSpeedKmh = validateNumberInRange(c.wind_speed_10m, 0, 250);
    const windDirectionDeg = validateNumberInRange(c.wind_direction_10m, 0, 360);
    const precipitationMm = validateNumberInRange(c.precipitation, 0, 500);
    const surfacePressureHpa = validateNumberInRange(c.surface_pressure, 700, 1100);
    const weatherCode = validateNumberInRange(c.weather_code, 0, 99);

    // Open-Meteo returns local Asia/Kolkata ISO string like "2026-11-28T01:45"
    const rawTimeStr = c.time as string;
    const measurementTimestamp =
      rawTimeStr.includes('+') || rawTimeStr.endsWith('Z')
        ? rawTimeStr
        : `${rawTimeStr}:00+05:30`;

    const payload: WeatherCurrentResponse = {
      station,
      status: 'ok',
      temperatureC,
      relativeHumidityPct,
      windSpeedKmh,
      windDirectionDeg,
      precipitationMm,
      surfacePressureHpa,
      weatherCode,
      weatherSummary: summarizeWmoWeatherCode(weatherCode),
      measurementTimestamp,
      retrievedAt,
      cacheHit: false,
      isStale: false,
      freshnessMinutes: 0,
      provider: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      usageTier: cfg.usageTier,
      dataClassification: 'model_current_weather',
      caveat:
        'Model-based current weather conditions interpolated for station coordinates, not direct ground-station anemometer/thermometer readings.',
    };

    weatherCache.set(station.id, {
      stationId: station.id,
      fetchedAtMs: nowMs,
      payload,
    });

    appendWeatherSnapshot(station.id, {
      timestamp: measurementTimestamp,
      temperatureC,
      relativeHumidityPct,
      windSpeedKmh,
      windDirectionDeg,
      precipitationMm,
      surfacePressureHpa,
      retrievedAt,
    });

    recordIngestionAttempt('open_meteo_weather', { success: true, recordsPersisted: 1 });
    return payload;
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Weather provider failure';
    recordIngestionAttempt('open_meteo_weather', { success: false, error: errorMsg });

    if (cached) {
      const freshnessMin = Math.max(
        0,
        Math.round((nowMs - new Date(cached.payload.retrievedAt).getTime()) / 60000),
      );
      return {
        ...cached.payload,
        status: 'stale',
        cacheHit: true,
        isStale: true,
        freshnessMinutes: freshnessMin,
        error: `Refresh failed (${errorMsg}); serving cached model snapshot.`,
      };
    }

    return {
      station,
      status: 'unavailable',
      temperatureC: null,
      relativeHumidityPct: null,
      windSpeedKmh: null,
      windDirectionDeg: null,
      precipitationMm: null,
      surfacePressureHpa: null,
      weatherCode: null,
      weatherSummary: 'Unavailable',
      measurementTimestamp: null,
      retrievedAt: new Date().toISOString(),
      cacheHit: false,
      isStale: false,
      freshnessMinutes: null,
      provider: 'Open-Meteo',
      attribution: 'Weather data by Open-Meteo.com (CC BY 4.0)',
      usageTier: cfg.usageTier,
      dataClassification: 'model_current_weather',
      caveat: 'Model-based current weather unavailable because provider could not be reached.',
      error: errorMsg,
    };
  }
}

export async function getStationHourlyAirQuality(station: MonitoringStation): Promise<{
  hourly: HourlyAirQualityPoint[];
  retrievedAt: string;
  isStale: boolean;
  provider: string;
  attribution: string;
  error?: string;
}> {
  const cached = airQualityCache.get(station.id);
  const nowMs = Date.now();
  if (cached && nowMs - cached.fetchedAtMs < AIR_QUALITY_TTL_MS) {
    return {
      hourly: cached.hourly,
      retrievedAt: cached.retrievedAt,
      isStale: false,
      provider: cached.provider,
      attribution: cached.attribution,
    };
  }

  const cfg = getOpenMeteoConfig();
  const url = `${cfg.airQualityHost}/v1/air-quality?latitude=${station.latitude}&longitude=${station.longitude}&hourly=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&past_days=7&forecast_days=1&timezone=Asia%2FKolkata${cfg.apiKeyParam}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`Open-Meteo Air Quality HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      hourly?: {
        time?: string[];
        pm10?: Array<number | null>;
        pm2_5?: Array<number | null>;
        carbon_monoxide?: Array<number | null>;
        nitrogen_dioxide?: Array<number | null>;
        sulphur_dioxide?: Array<number | null>;
        ozone?: Array<number | null>;
      };
    };

    const h = json.hourly;
    if (!h || !Array.isArray(h.time)) {
      throw new Error('Open-Meteo Air Quality payload missing hourly time array');
    }

    // Filter out future forecast hours so observed/reanalysis series ends at current hour
    const nowCutoffMs = Date.now() + 15 * 60 * 1000;
    const points: HourlyAirQualityPoint[] = [];

    for (let i = 0; i < h.time.length; i++) {
      const rawTime = h.time[i];
      const iso = rawTime.includes('+') || rawTime.endsWith('Z') ? rawTime : `${rawTime}:00+05:30`;
      const tsMs = new Date(iso).getTime();
      if (Number.isNaN(tsMs) || tsMs > nowCutoffMs) continue;

      const pm25 = validateNumberInRange(h.pm2_5?.[i], 0, 1500);
      const pm10 = validateNumberInRange(h.pm10?.[i], 0, 2000);
      const no2 = validateNumberInRange(h.nitrogen_dioxide?.[i], 0, 1500);
      const so2 = validateNumberInRange(h.sulphur_dioxide?.[i], 0, 2500);
      const coUg = validateNumberInRange(h.carbon_monoxide?.[i], 0, 100000);
      // Open-Meteo provides CO in ug/m3; CPCB NAQI requires mg/m3
      const coMgM3 = coUg !== null ? Number((coUg / 1000).toFixed(3)) : null;
      const o3 = validateNumberInRange(h.ozone?.[i], 0, 1500);

      const subVals = [
        computeSingleSubIndex('PM2.5', pm25),
        computeSingleSubIndex('PM10', pm10),
        computeSingleSubIndex('NO2', no2),
        computeSingleSubIndex('SO2', so2),
        computeSingleSubIndex('CO', coMgM3),
        computeSingleSubIndex('O3', o3),
      ].filter((v): v is number => v !== null);

      points.push({
        timestamp: iso,
        pm25,
        pm10,
        no2,
        so2,
        coMgM3,
        o3,
        estimatedHourlyCpcbSubIndex: subVals.length > 0 ? Math.max(...subVals) : null,
      });
    }

    const retrievedAt = new Date().toISOString();
    const provider = 'Open-Meteo CAMS Air Quality';
    const attribution = 'Copernicus Atmosphere Monitoring Service (CAMS) via Open-Meteo (CC BY 4.0)';

    airQualityCache.set(station.id, {
      stationId: station.id,
      fetchedAtMs: nowMs,
      retrievedAt,
      provider,
      attribution,
      hourly: points,
    });

    recordIngestionAttempt('open_meteo_air_quality', {
      success: true,
      recordsPersisted: points.length,
    });

    return {
      hourly: points,
      retrievedAt,
      isStale: false,
      provider,
      attribution,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Air quality provider failure';
    recordIngestionAttempt('open_meteo_air_quality', { success: false, error: errorMsg });

    if (cached) {
      return {
        hourly: cached.hourly,
        retrievedAt: cached.retrievedAt,
        isStale: true,
        provider: cached.provider,
        attribution: cached.attribution,
        error: `Refresh failed (${errorMsg}); serving cached hourly dataset.`,
      };
    }

    return {
      hourly: [],
      retrievedAt: new Date().toISOString(),
      isStale: false,
      provider: 'Open-Meteo CAMS Air Quality',
      attribution: 'Copernicus Atmosphere Monitoring Service (CAMS) via Open-Meteo (CC BY 4.0)',
      error: errorMsg,
    };
  }
}

export async function getStationHourlyWeatherHistory(
  station: MonitoringStation,
): Promise<Array<{ timestamp: string; tempC: number | null; humidityPct: number | null; windSpeedKmh: number | null }>> {
  const cfg = getOpenMeteoConfig();
  const url = `${cfg.weatherHost}/v1/forecast?latitude=${station.latitude}&longitude=${station.longitude}&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m&past_days=7&forecast_days=2&timezone=Asia%2FKolkata${cfg.apiKeyParam}`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      hourly?: {
        time?: string[];
        temperature_2m?: Array<number | null>;
        relative_humidity_2m?: Array<number | null>;
        wind_speed_10m?: Array<number | null>;
      };
    };
    const h = json.hourly;
    if (!h?.time) return [];
    return h.time.map((t, i) => ({
      timestamp: t.includes('+') || t.endsWith('Z') ? t : `${t}:00+05:30`,
      tempC: validateNumberInRange(h.temperature_2m?.[i], -20, 60),
      humidityPct: validateNumberInRange(h.relative_humidity_2m?.[i], 0, 100),
      windSpeedKmh: validateNumberInRange(h.wind_speed_10m?.[i], 0, 250),
    }));
  } catch {
    return [];
  }
}

export async function fetchOSRMRoutes(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
): Promise<
  Array<{
    distanceKm: number;
    durationMin: number;
    coordinates: [number, number][];
    geometrySource: 'osrm_road_network' | 'corridor_waypoint_fallback';
  }>
> {
  const url = `https://router.project-osrm.org/route/v1/driving/${originLon},${originLat};${destLon},${destLat}?alternatives=true&overview=full&geometries=geojson`;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const json = (await res.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: Array<[number, number]> };
      }>;
    };
    if (!json.routes || json.routes.length === 0) {
      throw new Error('OSRM returned zero routes');
    }
    const mapped: Array<{
      distanceKm: number;
      durationMin: number;
      coordinates: [number, number][];
      geometrySource: 'osrm_road_network' | 'corridor_waypoint_fallback';
    }> = json.routes.slice(0, 3).map((r) => ({
      distanceKm: Number((r.distance / 1000).toFixed(2)),
      durationMin: Math.max(1, Math.round(r.duration / 60)),
      coordinates: (r.geometry?.coordinates ?? []).map(
        ([lon, lat]) => [lat, lon] as [number, number],
      ),
      geometrySource: 'osrm_road_network',
    }));

    // If OSRM returns only 1 route, synthesize an explicit secondary arterial corridor detour for comparison
    if (mapped.length === 1) {
      const midLat = (originLat + destLat) / 2 + 0.018;
      const midLon = (originLon + destLon) / 2 - 0.016;
      const altCoords = interpolateWaypoints([
        [originLat, originLon],
        [midLat, midLon],
        [destLat, destLon],
      ]);
      const baseDist = mapped[0].distanceKm;
      mapped.push({
        distanceKm: Number((baseDist * 1.16).toFixed(2)),
        durationMin: Math.round(mapped[0].durationMin * 1.14),
        coordinates: altCoords,
        geometrySource: 'corridor_waypoint_fallback',
      });
    }
    return mapped;
  } catch {
    // Deterministic corridor waypoint fallback when OSRM is unreachable
    const midLatA = (originLat + destLat) / 2 + 0.012;
    const midLonA = (originLon + destLon) / 2 + 0.012;
    const midLatB = (originLat + destLat) / 2 - 0.015;
    const midLonB = (originLon + destLon) / 2 - 0.014;
    const directKm = haversineKm(originLat, originLon, destLat, destLon);
    return [
      {
        distanceKm: Number((directKm * 1.24).toFixed(2)),
        durationMin: Math.max(8, Math.round((directKm * 1.24 / 22) * 60)),
        coordinates: interpolateWaypoints([
          [originLat, originLon],
          [midLatA, midLonA],
          [destLat, destLon],
        ]),
        geometrySource: 'corridor_waypoint_fallback',
      },
      {
        distanceKm: Number((directKm * 1.36).toFixed(2)),
        durationMin: Math.max(10, Math.round((directKm * 1.36 / 23) * 60)),
        coordinates: interpolateWaypoints([
          [originLat, originLon],
          [midLatB, midLonB],
          [destLat, destLon],
        ]),
        geometrySource: 'corridor_waypoint_fallback',
      },
    ];
  }
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function interpolateWaypoints(pts: Array<[number, number]>, stepsPerSeg = 14): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [lat1, lon1] = pts[i];
    const [lat2, lon2] = pts[i + 1];
    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      out.push([lat1 + (lat2 - lat1) * t, lon1 + (lon2 - lon1) * t]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
