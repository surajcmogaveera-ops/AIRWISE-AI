import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  HourlyAirQualityPoint,
  IngestionRunStatus,
  IoTDevice,
  IoTSensorReading,
  WeatherCurrentResponse,
  WeatherHistorySnapshot,
} from '../src/shared/types.ts';

interface CachedAirQualityEntry {
  stationId: string;
  fetchedAtMs: number;
  retrievedAt: string;
  provider: string;
  attribution: string;
  hourly: HourlyAirQualityPoint[];
}

interface CachedWeatherEntry {
  stationId: string;
  fetchedAtMs: number;
  payload: WeatherCurrentResponse;
}

interface StoredIoTDeviceRecord {
  id: string;
  name: string;
  roomLabel: string;
  hardwareProfile: string;
  nearestStationId: string;
  calibrationOffsetPm25: number;
  firmwareVersion: string;
  tokenHash: string;
  createdAt: string;
}

interface PersistedState {
  ingestionStatus: Record<string, IngestionRunStatus>;
  weatherHistory: Record<string, WeatherHistorySnapshot[]>;
  iotDevices: StoredIoTDeviceRecord[];
  iotReadings: IoTSensorReading[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_PATH = path.join(DATA_DIR, 'airwise-store.json');

const DEFAULT_STATE: PersistedState = {
  ingestionStatus: {
    open_meteo_air_quality: {
      source: 'Open-Meteo CAMS Air Quality',
      lastAttemptAt: null,
      lastSuccessAt: null,
      latestStatus: 'never_run',
      latestError: null,
      recordsPersisted: 0,
    },
    open_meteo_weather: {
      source: 'Open-Meteo Model Weather',
      lastAttemptAt: null,
      lastSuccessAt: null,
      latestStatus: 'never_run',
      latestError: null,
      recordsPersisted: 0,
    },
    iot_ingestion: {
      source: 'ESP32 Sensor Ingestion',
      lastAttemptAt: null,
      lastSuccessAt: null,
      latestStatus: 'never_run',
      latestError: null,
      recordsPersisted: 0,
    },
  },
  weatherHistory: {},
  iotDevices: [],
  iotReadings: [],
};

function loadState(): PersistedState {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return structuredClone(DEFAULT_STATE);
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      ingestionStatus: {
        ...DEFAULT_STATE.ingestionStatus,
        ...(parsed.ingestionStatus ?? {}),
      },
      weatherHistory: parsed.weatherHistory ?? {},
      iotDevices: parsed.iotDevices ?? [],
      iotReadings: parsed.iotReadings ?? [],
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let state: PersistedState = loadState();

function persistState(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Failed to persist store state:', err);
  }
}

export const airQualityCache = new Map<string, CachedAirQualityEntry>();
export const weatherCache = new Map<string, CachedWeatherEntry>();

export function recordIngestionAttempt(
  key: 'open_meteo_air_quality' | 'open_meteo_weather' | 'iot_ingestion',
  result: { success: boolean; error?: string; recordsPersisted?: number },
): void {
  const now = new Date().toISOString();
  const prev = state.ingestionStatus[key] ?? {
    source: key,
    lastAttemptAt: null,
    lastSuccessAt: null,
    latestStatus: 'never_run',
    latestError: null,
    recordsPersisted: 0,
  };

  state.ingestionStatus[key] = {
    source: prev.source,
    lastAttemptAt: now,
    // P0 invariant: lastSuccessAt represents the latest SUCCESSFUL ingestion only
    lastSuccessAt: result.success ? now : prev.lastSuccessAt,
    latestStatus: result.success ? 'success' : 'error',
    latestError: result.success ? null : (result.error ?? 'Unknown error'),
    recordsPersisted: prev.recordsPersisted + (result.recordsPersisted ?? 0),
  };
  persistState();
}

export function getIngestionStatuses(): IngestionRunStatus[] {
  return Object.values(state.ingestionStatus);
}

export function appendWeatherSnapshot(stationId: string, snapshot: WeatherHistorySnapshot): void {
  const existing = state.weatherHistory[stationId] ?? [];
  const last = existing[existing.length - 1];
  if (last && last.timestamp === snapshot.timestamp) {
    return;
  }
  const updated = [...existing, snapshot].slice(-240);
  state.weatherHistory[stationId] = updated;
  persistState();
}

export function getWeatherHistory(stationId: string): WeatherHistorySnapshot[] {
  return state.weatherHistory[stationId] ?? [];
}

export function hashDeviceToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function createIoTDevice(input: {
  name: string;
  roomLabel: string;
  hardwareProfile: string;
  nearestStationId: string;
  calibrationOffsetPm25: number;
  firmwareVersion: string;
}): { device: IoTDevice; rawToken: string } {
  const id = `esp32-${crypto.randomBytes(4).toString('hex')}`;
  const rawToken = `aw_dev_${crypto.randomBytes(18).toString('hex')}`;
  const createdAt = new Date().toISOString();

  const record: StoredIoTDeviceRecord = {
    id,
    name: input.name,
    roomLabel: input.roomLabel,
    hardwareProfile: input.hardwareProfile,
    nearestStationId: input.nearestStationId,
    calibrationOffsetPm25: input.calibrationOffsetPm25,
    firmwareVersion: input.firmwareVersion,
    tokenHash: hashDeviceToken(rawToken),
    createdAt,
  };

  state.iotDevices.push(record);
  persistState();

  return {
    device: {
      id: record.id,
      name: record.name,
      roomLabel: record.roomLabel,
      hardwareProfile: record.hardwareProfile,
      nearestStationId: record.nearestStationId,
      calibrationOffsetPm25: record.calibrationOffsetPm25,
      firmwareVersion: record.firmwareVersion,
      createdAt: record.createdAt,
      lastReadingAt: null,
      status: 'awaiting_first_reading',
      latestReading: null,
    },
    rawToken,
  };
}

export function authenticateIoTDevice(deviceId: string, rawToken: string): StoredIoTDeviceRecord | null {
  const record = state.iotDevices.find((d) => d.id === deviceId);
  if (!record) return null;
  const candidateHash = hashDeviceToken(rawToken);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(record.tokenHash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  return record;
}

export function getIoTDeviceRecord(deviceId: string): StoredIoTDeviceRecord | null {
  return state.iotDevices.find((d) => d.id === deviceId) ?? null;
}

export function saveIoTReading(reading: Omit<IoTSensorReading, 'id' | 'receivedAt'>): IoTSensorReading {
  const full: IoTSensorReading = {
    ...reading,
    id: `rd-${crypto.randomBytes(5).toString('hex')}`,
    receivedAt: new Date().toISOString(),
  };
  state.iotReadings.push(full);
  if (state.iotReadings.length > 2000) {
    state.iotReadings = state.iotReadings.slice(-2000);
  }
  recordIngestionAttempt('iot_ingestion', { success: true, recordsPersisted: 1 });
  persistState();
  return full;
}

export function listIoTDevices(): IoTDevice[] {
  const nowMs = Date.now();
  return state.iotDevices.map((rec) => {
    const readings = state.iotReadings
      .filter((r) => r.deviceId === rec.id)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const latest = readings[0] ?? null;
    let status: IoTDevice['status'] = 'awaiting_first_reading';
    if (latest) {
      const ageMin = (nowMs - new Date(latest.timestamp).getTime()) / 60000;
      status = ageMin <= 30 ? 'online' : 'stale';
    }
    return {
      id: rec.id,
      name: rec.name,
      roomLabel: rec.roomLabel,
      hardwareProfile: rec.hardwareProfile,
      nearestStationId: rec.nearestStationId,
      calibrationOffsetPm25: rec.calibrationOffsetPm25,
      firmwareVersion: rec.firmwareVersion,
      createdAt: rec.createdAt,
      lastReadingAt: latest ? latest.timestamp : null,
      status,
      latestReading: latest,
    };
  });
}

export function getIoTDeviceReadings(deviceId: string, limit = 48): IoTSensorReading[] {
  return state.iotReadings
    .filter((r) => r.deviceId === deviceId)
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .slice(-limit);
}
