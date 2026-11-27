import { type FunctionDeclaration, GoogleGenAI, Type } from '@google/genai';
import { computeCpcbStationAqi, getPrecautionsForCategory } from '../src/shared/cpcbAqi.ts';
import type {
  AssistantChatResponse,
  AssistantToolTrace,
  StationAirQualityResponse,
} from '../src/shared/types.ts';
import { runStationForecast } from './mlForecast.ts';
import { getStationHourlyAirQuality, getStationWeather } from './providers.ts';
import { compareBengaluruRoutes } from './routesIntelligence.ts';
import { BENGALURU_STATIONS, findStationById } from './stations.ts';
import { getIngestionStatuses, listIoTDevices } from './store.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_all_stations_overview',
    description:
      'List all Bengaluru monitoring stations with their IDs, coordinates, zone types, and current CPCB AQI summary.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_station_air_quality',
    description:
      'Retrieve validated CPCB National AQI, dominant pollutant sub-index, all 6 pollutant sub-indices, completeness percentage, measurement timestamp, and provider attribution for a specific Bengaluru station.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        station_id: {
          type: Type.STRING,
          description: 'Station ID such as blr-btm-layout, blr-silk-board, blr-hebbal, blr-peenya, blr-jayanagar, blr-city-railway, blr-hombegowda, or blr-kadabesanahalli.',
        },
      },
      required: ['station_id'],
    },
  },
  {
    name: 'get_weather_context',
    description:
      'Retrieve current model-based weather (temperature, humidity, wind speed/direction, precipitation, pressure) and freshness metadata for a station.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        station_id: { type: Type.STRING, description: 'Station ID.' },
      },
      required: ['station_id'],
    },
  },
  {
    name: 'get_ml_forecast',
    description:
      'Retrieve 24-hour walk-forward ML forecast (PM2.5, PM10, projected AQI, 90% prediction interval) and validation metrics (MAE, RMSE, R2) for a station.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        station_id: { type: Type.STRING, description: 'Station ID.' },
      },
      required: ['station_id'],
    },
  },
  {
    name: 'compare_routes_exposure',
    description:
      'Compare pollution exposure (IDW-estimated AQI, spatial coverage %, uncertainty) across alternative Bengaluru corridors between an origin and destination.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        origin: { type: Type.STRING, description: 'Origin location name or hub ID.' },
        destination: { type: Type.STRING, description: 'Destination location name or hub ID.' },
      },
      required: ['origin', 'destination'],
    },
  },
  {
    name: 'get_indoor_iot_status',
    description:
      'Retrieve registered ESP32 indoor air quality sensors, their latest telemetry, and outdoor comparison status.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_ingestion_health',
    description: 'Check data provider ingestion attempt timestamps, last success timestamps, and errors.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

export async function buildStationAirQualityPayload(
  stationId: string,
): Promise<StationAirQualityResponse> {
  const station = findStationById(stationId);
  if (!station) {
    return {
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
      methodologyNote: 'Valid station_id is required; multi-station readings are never combined.',
      precautions: [],
      error: 'station_id_required',
    };
  }

  const aq = await getStationHourlyAirQuality(station);
  const cpcb = computeCpcbStationAqi(aq.hourly);
  const latestPoint = aq.hourly[aq.hourly.length - 1] ?? null;
  const measurementTimestamp = latestPoint ? latestPoint.timestamp : null;
  const freshnessMinutes = measurementTimestamp
    ? Math.max(0, Math.round((Date.now() - new Date(measurementTimestamp).getTime()) / 60000))
    : null;

  return {
    calculationStatus: cpcb.calculationStatus,
    station,
    aqi: cpcb.aqi,
    category: cpcb.category,
    dominantPollutant: cpcb.dominantPollutant,
    dominantSubIndex: cpcb.dominantSubIndex,
    dominantReason: cpcb.dominantReason,
    subIndices: cpcb.subIndices,
    validPollutantCount: cpcb.validPollutantCount,
    completenessPercent: cpcb.completenessPercent,
    measurementTimestamp,
    retrievedAt: aq.retrievedAt,
    freshnessMinutes,
    isStale: aq.isStale,
    provider: aq.provider,
    attribution: aq.attribution,
    dataClassification: 'copernicus_cams_reanalysis',
    methodologyNote: cpcb.methodologyNote,
    precautions: getPrecautionsForCategory(cpcb.category),
    error: aq.error,
  };
}

async function executeAssistantTool(
  name: string,
  args: Record<string, unknown>,
  defaultStationId: string,
): Promise<{ result: unknown; trace: AssistantToolTrace }> {
  const stationId = typeof args.station_id === 'string' && args.station_id ? args.station_id : defaultStationId;

  if (name === 'get_all_stations_overview') {
    const summaries = await Promise.all(
      BENGALURU_STATIONS.map(async (st) => {
        const res = await buildStationAirQualityPayload(st.id);
        return {
          id: st.id,
          name: st.name,
          zoneType: st.zoneType,
          aqi: res.aqi,
          category: res.category,
          dominantPollutant: res.dominantPollutant,
          measurementTimestamp: res.measurementTimestamp,
        };
      }),
    );
    return {
      result: { stations: summaries },
      trace: {
        toolName: name,
        args: {},
        dataClassification: 'copernicus_cams_reanalysis + cpcb_naqi',
        timestamp: new Date().toISOString(),
        summary: `Inspected ${summaries.length} Bengaluru stations`,
      },
    };
  }

  if (name === 'get_station_air_quality') {
    const payload = await buildStationAirQualityPayload(stationId);
    return {
      result: payload,
      trace: {
        toolName: name,
        args: { station_id: stationId },
        dataClassification: payload.dataClassification,
        timestamp: payload.measurementTimestamp,
        summary: `${payload.station?.name ?? stationId}: AQI ${payload.aqi ?? 'Unavailable'} (${payload.category})`,
      },
    };
  }

  if (name === 'get_weather_context') {
    const st = findStationById(stationId) ?? BENGALURU_STATIONS[0];
    const w = await getStationWeather(st);
    return {
      result: w,
      trace: {
        toolName: name,
        args: { station_id: st.id },
        dataClassification: w.dataClassification,
        timestamp: w.measurementTimestamp,
        summary: `${st.shortName} model weather: ${w.temperatureC ?? 'N/A'}°C, wind ${w.windSpeedKmh ?? 'N/A'} km/h`,
      },
    };
  }

  if (name === 'get_ml_forecast') {
    const st = findStationById(stationId) ?? BENGALURU_STATIONS[0];
    const fc = await runStationForecast(st);
    return {
      result: {
        status: fc.status,
        selectedModel: fc.selectedModel,
        modelsEvaluated: fc.modelsEvaluated,
        next6Hours: fc.points.slice(0, 6),
        peak24h: fc.points.reduce(
          (max, p) => (p.projectedAqi > max.projectedAqi ? p : max),
          fc.points[0] ?? { projectedAqi: 0 },
        ),
        caveat: fc.caveat,
      },
      trace: {
        toolName: name,
        args: { station_id: st.id },
        dataClassification: fc.dataClassification,
        timestamp: fc.trainedAt,
        summary: `${st.shortName} ML forecast (${fc.selectedModel ?? fc.status})`,
      },
    };
  }

  if (name === 'compare_routes_exposure') {
    const origin = typeof args.origin === 'string' ? args.origin : 'koramangala';
    const destination = typeof args.destination === 'string' ? args.destination : 'whitefield';
    const routes = await compareBengaluruRoutes(origin, destination);
    return {
      result: {
        origin: routes.origin,
        destination: routes.destination,
        coverageNote: routes.coverageNote,
        alternatives: routes.alternatives.map((a) => ({
          label: a.label,
          distanceKm: a.distanceKm,
          durationMin: a.durationMin,
          meanEstimatedAqi: a.meanEstimatedAqi,
          peakEstimatedAqi: a.peakEstimatedAqi,
          spatialCoveragePct: a.spatialCoveragePct,
          uncertaintyLevel: a.uncertaintyLevel,
          exposureScore: a.exposureScore,
          isLowerExposureOption: a.isLowerExposureOption,
        })),
      },
      trace: {
        toolName: name,
        args: { origin, destination },
        dataClassification: routes.dataClassification,
        timestamp: routes.generatedAt,
        summary: `Compared ${routes.alternatives.length} corridors (${routes.origin.name} → ${routes.destination.name})`,
      },
    };
  }

  if (name === 'get_indoor_iot_status') {
    const devices = listIoTDevices();
    return {
      result: {
        deviceCount: devices.length,
        devices,
        note:
          devices.length === 0
            ? 'No ESP32 indoor sensors are currently registered or transmitting.'
            : 'Indoor readings come from uncalibrated/offset-calibrated ESP32 sensors and are not equivalent to reference CAAQMS stations.',
      },
      trace: {
        toolName: name,
        args: {},
        dataClassification: 'uncalibrated_iot_sensor',
        timestamp: new Date().toISOString(),
        summary: `${devices.length} indoor IoT sensor(s) checked`,
      },
    };
  }

  if (name === 'get_ingestion_health') {
    const statuses = getIngestionStatuses();
    return {
      result: { statuses },
      trace: {
        toolName: name,
        args: {},
        dataClassification: 'system_ingestion_telemetry',
        timestamp: new Date().toISOString(),
        summary: `Checked ${statuses.length} provider pipelines`,
      },
    };
  }

  return {
    result: { error: `Unknown tool: ${name}` },
    trace: {
      toolName: name,
      args,
      dataClassification: 'unknown',
      timestamp: new Date().toISOString(),
      summary: `Unknown tool ${name}`,
    },
  };
}

export async function runGroundedAssistantChat(input: {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  activeStationId: string;
}): Promise<AssistantChatResponse> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in server secrets. Configure GEMINI_API_KEY in Settings > Secrets to enable the grounded AI assistant.',
    );
  }

  const systemInstruction = `You are the AIRWISE AI Grounded Environmental Intelligence Assistant for Bengaluru, India.
Active user-selected station: ${input.activeStationId}.

MANDATORY DATA INTEGRITY RULES:
1. NEVER invent, guess, or recall AQI numbers, pollutant concentrations, weather figures, forecasts, or sensor status from memory. ALWAYS call the provided backend tools first to fetch verified live data.
2. Clearly distinguish data classifications in your explanation:
   - Air quality indices are computed via India CPCB NAQI methodology from Copernicus CAMS / Open-Meteo hourly reanalysis data (or direct station feeds where noted).
   - Weather metrics from Open-Meteo are model-based current conditions, not direct ground-station anemometer readings.
   - ML forecasts are walk-forward model projections with 90% prediction intervals, not measurements.
   - Route exposure uses Inverse-Distance-Weighted (IDW) spatial interpolation and reports spatial coverage %.
   - Indoor IoT sensors are uncalibrated ESP32 nodes until hardware is registered and transmitting.
3. Always state the exact measurement timestamp and dominant pollutant sub-index (never claim a pollutant is dominant by raw concentration; CPCB AQI dominance is determined by highest valid sub-index).
4. If any data source or indoor sensor is unavailable or insufficient, report that explicitly rather than fabricating an answer.
5. Keep answers concise, clear, structured, and scientifically accurate.`;

  const contents: Array<{ role: string; parts: Array<Record<string, unknown>> }> = [
    ...input.history.slice(-8).map((m) => ({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.text }],
    })),
    { role: 'user', parts: [{ text: input.message }] },
  ];

  const toolTraces: AssistantToolTrace[] = [];
  const modelName = 'gemini-4-hydrogen';

  let currentResponse = await ai.models.generateContent({
    model: modelName,
    contents: contents as never,
    config: {
      systemInstruction,
      tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
    },
  });

  // Up to 4 rounds of tool calling
  for (let hop = 0; hop < 4; hop++) {
    const fnCalls = currentResponse.functionCalls;
    if (!fnCalls || fnCalls.length === 0) break;

    const modelContent = currentResponse.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent as never);
    }

    const functionResponses: Array<Record<string, unknown>> = [];
    for (const call of fnCalls) {
      const { result, trace } = await executeAssistantTool(
        call.name ?? 'unknown',
        (call.args as Record<string, unknown>) ?? {},
        input.activeStationId,
      );
      toolTraces.push(trace);
      functionResponses.push({
        functionResponse: {
          id: call.id,
          name: call.name,
          response: { result },
        },
      });
    }

    contents.push({
      role: 'user',
      parts: functionResponses,
    });

    currentResponse = await ai.models.generateContent({
      model: modelName,
      contents: contents as never,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
      },
    });
  }

  const reply =
    currentResponse.text?.trim() ||
    'Unable to generate a grounded response from the retrieved environmental data.';

  return {
    reply,
    model: modelName,
    generatedAt: new Date().toISOString(),
    toolTraces,
  };
}
