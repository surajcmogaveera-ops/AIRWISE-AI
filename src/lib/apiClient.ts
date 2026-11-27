import type {
  AirQualityHistoryResponse,
  AqiCategory,
  AssistantChatResponse,
  ForecastResponse,
  IngestionRunStatus,
  IoTDevice,
  IoTSensorReading,
  MonitoringStation,
  PollutantKey,
  RouteComparisonResponse,
  StationAirQualityResponse,
  WeatherCurrentResponse,
  WeatherHistorySnapshot,
} from '../shared/types.ts';

export interface StationSummaryRow {
  station: MonitoringStation;
  aqi: number | null;
  category: AqiCategory;
  dominantPollutant: PollutantKey | null;
  measurementTimestamp: string | null;
  calculationStatus: string;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  temperatureC: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
}

export interface CorridorHub {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  getHealth: () =>
    fetchJson<{
      status: string;
      geminiConfigured: boolean;
      openMeteoUsageTier: string;
      timestamp: string;
    }>('/api/v1/health'),

  getIngestionStatus: () =>
    fetchJson<{ statuses: IngestionRunStatus[]; checkedAt: string }>('/api/v1/ingestion/status'),

  getStationsSummary: () =>
    fetchJson<{ stations: MonitoringStation[]; summaries: StationSummaryRow[] }>(
      '/api/v1/stations?include_summary=true',
    ),

  getCurrentAirQuality: (stationId: string) =>
    fetchJson<StationAirQualityResponse>(
      `/api/v1/air-quality/current?station_id=${encodeURIComponent(stationId)}`,
    ),

  getAirQualityHistory: (stationId: string, hours = 72) =>
    fetchJson<AirQualityHistoryResponse>(
      `/api/v1/air-quality/history?station_id=${encodeURIComponent(stationId)}&hours=${hours}`,
    ),

  getCurrentWeather: (stationId: string) =>
    fetchJson<WeatherCurrentResponse>(
      `/api/v1/weather/current?station_id=${encodeURIComponent(stationId)}`,
    ),

  getWeatherHistory: (stationId: string) =>
    fetchJson<{
      station: MonitoringStation;
      snapshots: WeatherHistorySnapshot[];
      note: string;
    }>(`/api/v1/weather/history?station_id=${encodeURIComponent(stationId)}`),

  getForecast: (stationId: string) =>
    fetchJson<ForecastResponse>(
      `/api/v1/forecast?station_id=${encodeURIComponent(stationId)}`,
    ),

  getRouteHubs: () => fetchJson<{ hubs: CorridorHub[] }>('/api/v1/routes/hubs'),

  compareRoutes: (origin: string, destination: string) =>
    fetchJson<RouteComparisonResponse>(
      `/api/v1/routes/compare?origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`,
    ),

  listIoTDevices: () => fetchJson<{ devices: IoTDevice[] }>('/api/v1/iot/devices'),

  registerIoTDevice: (payload: {
    name: string;
    roomLabel: string;
    nearestStationId: string;
    calibrationOffsetPm25: number;
    hardwareProfile?: string;
  }) =>
    fetchJson<{ device: IoTDevice; rawToken: string }>('/api/v1/iot/devices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getIoTReadings: (deviceId: string) =>
    fetchJson<{ deviceId: string; readings: IoTSensorReading[] }>(
      `/api/v1/iot/devices/${encodeURIComponent(deviceId)}/readings`,
    ),

  ingestIoTReading: (
    rawToken: string,
    payload: {
      deviceId: string;
      pm25: number;
      pm10?: number;
      temperatureC?: number;
      humidityPct?: number;
      co2Ppm?: number;
    },
  ) =>
    fetchJson<{ reading: IoTSensorReading }>('/api/v1/iot/ingest', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-device-token': rawToken,
      },
      body: JSON.stringify(payload),
    }),

  chatAssistant: (payload: {
    message: string;
    history: Array<{ role: 'user' | 'model'; text: string }>;
    activeStationId: string;
  }) =>
    fetchJson<AssistantChatResponse>('/api/v1/assistant/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
};
