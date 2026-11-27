export type PollutantKey = 'PM2.5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3';

export type AqiCategory =
  | 'Good'
  | 'Satisfactory'
  | 'Moderate'
  | 'Poor'
  | 'Very Poor'
  | 'Severe'
  | 'Unavailable';

export type DataClassification =
  | 'observed_ground_station'
  | 'copernicus_cams_reanalysis'
  | 'model_current_weather'
  | 'ml_forecast'
  | 'idw_interpolated_estimate'
  | 'uncalibrated_iot_sensor';

export interface MonitoringStation {
  id: string;
  name: string;
  shortName: string;
  city: string;
  state: string;
  zoneType: 'Urban Traffic' | 'Residential' | 'Industrial' | 'IT Corridor' | 'Central Basin';
  latitude: number;
  longitude: number;
  elevationM: number;
  operator: string;
}

export interface PollutantSubIndex {
  pollutant: PollutantKey;
  label: string;
  unit: string;
  averagingWindowHours: 24 | 8;
  validHours: number;
  requiredHours: number;
  meanConcentration: number | null;
  latestConcentration: number | null;
  subIndex: number | null;
  category: AqiCategory;
  isValidForAqi: boolean;
  contributionPercent: number | null;
  healthNote: string;
  typicalSources: string;
}

export interface StationAirQualityResponse {
  calculationStatus: 'computed' | 'insufficient_data' | 'station_id_required';
  station: MonitoringStation | null;
  aqi: number | null;
  category: AqiCategory;
  dominantPollutant: PollutantKey | null;
  dominantSubIndex: number | null;
  dominantReason: string | null;
  subIndices: PollutantSubIndex[];
  validPollutantCount: number;
  completenessPercent: number;
  measurementTimestamp: string | null;
  retrievedAt: string;
  freshnessMinutes: number | null;
  isStale: boolean;
  provider: string;
  attribution: string;
  dataClassification: DataClassification;
  methodologyNote: string;
  precautions: string[];
  error?: string;
}

export interface HourlyAirQualityPoint {
  timestamp: string;
  pm25: number | null;
  pm10: number | null;
  no2: number | null;
  so2: number | null;
  coMgM3: number | null;
  o3: number | null;
  estimatedHourlyCpcbSubIndex: number | null;
}

export interface AirQualityHistoryResponse {
  station: MonitoringStation;
  hoursRequested: number;
  hoursAvailable: number;
  completenessPercent: number;
  missingHours: number;
  dataClassification: DataClassification;
  provider: string;
  attribution: string;
  retrievedAt: string;
  points: HourlyAirQualityPoint[];
}

export interface WeatherCurrentResponse {
  station: MonitoringStation;
  status: 'ok' | 'stale' | 'unavailable';
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  precipitationMm: number | null;
  surfacePressureHpa: number | null;
  weatherCode: number | null;
  weatherSummary: string;
  measurementTimestamp: string | null;
  retrievedAt: string;
  cacheHit: boolean;
  isStale: boolean;
  freshnessMinutes: number | null;
  provider: string;
  attribution: string;
  usageTier: string;
  dataClassification: 'model_current_weather';
  caveat: string;
  error?: string;
}

export interface WeatherHistorySnapshot {
  timestamp: string;
  temperatureC: number | null;
  relativeHumidityPct: number | null;
  windSpeedKmh: number | null;
  windDirectionDeg: number | null;
  precipitationMm: number | null;
  surfacePressureHpa: number | null;
  retrievedAt: string;
}

export interface ModelEvaluationMetric {
  modelId: string;
  modelName: string;
  description: string;
  mae: number;
  rmse: number;
  r2: number;
  validationHours: number;
  isSelected: boolean;
}

export interface ForecastPoint {
  timestamp: string;
  horizonHour: number;
  predictedPm25: number;
  lower90Pm25: number;
  upper90Pm25: number;
  predictedPm10: number;
  projectedAqi: number;
  projectedCategory: AqiCategory;
}

export interface ForecastResponse {
  status: 'ready' | 'insufficient_history' | 'unavailable';
  station: MonitoringStation;
  dataClassification: 'ml_forecast';
  trainedAt: string;
  trainingWindowHours: number;
  validationWindowHours: number;
  selectedModel: string | null;
  modelsEvaluated: ModelEvaluationMetric[];
  points: ForecastPoint[];
  caveat: string;
  unavailableReason?: string;
}

export interface RouteSegmentAnalysis {
  index: number;
  latitude: number;
  longitude: number;
  nearestStationId: string;
  nearestStationName: string;
  nearestStationDistanceKm: number;
  isWithinMeasuredRadius: boolean;
  estimatedPm25: number;
  estimatedPm10: number;
  estimatedNo2: number;
  estimatedAqi: number;
}

export interface RouteAlternative {
  id: string;
  label: string;
  distanceKm: number;
  durationMin: number;
  geometrySource: 'osrm_road_network' | 'corridor_waypoint_fallback';
  coordinates: [number, number][]; // [lat, lon]
  meanEstimatedAqi: number;
  peakEstimatedAqi: number;
  meanEstimatedPm25: number;
  spatialCoveragePct: number;
  uncertaintyLevel: 'low' | 'moderate' | 'high';
  exposureScore: number; // AQI * hours
  isLowerExposureOption: boolean;
  segments: RouteSegmentAnalysis[];
}

export interface RouteComparisonResponse {
  origin: { name: string; latitude: number; longitude: number };
  destination: { name: string; latitude: number; longitude: number };
  generatedAt: string;
  dataClassification: 'idw_interpolated_estimate';
  coverageNote: string;
  alternatives: RouteAlternative[];
}

export interface IoTDevice {
  id: string;
  name: string;
  roomLabel: string;
  hardwareProfile: string;
  nearestStationId: string;
  calibrationOffsetPm25: number;
  firmwareVersion: string;
  createdAt: string;
  lastReadingAt: string | null;
  status: 'online' | 'stale' | 'awaiting_first_reading';
  latestReading: IoTSensorReading | null;
}

export interface IoTSensorReading {
  id: string;
  deviceId: string;
  timestamp: string;
  receivedAt: string;
  pm25: number;
  pm10: number | null;
  temperatureC: number | null;
  humidityPct: number | null;
  co2Ppm: number | null;
  calibrationMode: 'raw_uncalibrated' | 'linear_offset_calibrated' | 'validation_packet';
  dataClassification: 'uncalibrated_iot_sensor';
}

export interface IngestionRunStatus {
  source: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  latestStatus: 'success' | 'error' | 'never_run';
  latestError: string | null;
  recordsPersisted: number;
}

export interface AssistantToolTrace {
  toolName: string;
  args: Record<string, unknown>;
  dataClassification: string;
  timestamp: string | null;
  summary: string;
}

export interface AssistantChatResponse {
  reply: string;
  model: string;
  generatedAt: string;
  toolTraces: AssistantToolTrace[];
  error?: string;
}
