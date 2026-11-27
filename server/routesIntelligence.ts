import { computeSingleSubIndex } from '../src/shared/cpcbAqi.ts';
import type {
  RouteAlternative,
  RouteComparisonResponse,
  RouteSegmentAnalysis,
} from '../src/shared/types.ts';
import { fetchOSRMRoutes, getStationHourlyAirQuality, haversineKm } from './providers.ts';
import { BENGALURU_STATIONS } from './stations.ts';

export interface CorridorLocation {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
}

export const BENGALURU_CORRIDOR_HUBS: CorridorLocation[] = [
  { id: 'koramangala', name: 'Koramangala 4th Block', latitude: 12.9352, longitude: 77.6245 },
  { id: 'whitefield', name: 'Whitefield ITPL', latitude: 12.9850, longitude: 77.7366 },
  { id: 'indiranagar', name: 'Indiranagar 100ft Rd', latitude: 12.9784, longitude: 77.6408 },
  { id: 'electronic-city', name: 'Electronic City Phase 1', latitude: 12.8452, longitude: 77.6602 },
  { id: 'mg-road', name: 'MG Road / Cubbon Park', latitude: 12.9756, longitude: 77.6066 },
  { id: 'hebbal', name: 'Hebbal Flyover', latitude: 13.0358, longitude: 77.5970 },
  { id: 'jayanagar', name: 'Jayanagar 4th Block', latitude: 12.9279, longitude: 77.5833 },
  { id: 'peenya', name: 'Peenya Industrial Hub', latitude: 13.0285, longitude: 77.5197 },
];

export function resolveLocation(input: string): CorridorLocation | null {
  const normalized = input.trim().toLowerCase();
  const hub = BENGALURU_CORRIDOR_HUBS.find(
    (h) => h.id === normalized || h.name.toLowerCase().includes(normalized),
  );
  if (hub) return hub;
  const st = BENGALURU_STATIONS.find(
    (s) => s.id === normalized || s.name.toLowerCase().includes(normalized),
  );
  if (st) {
    return { id: st.id, name: st.name, latitude: st.latitude, longitude: st.longitude };
  }
  return null;
}

interface StationLatestVector {
  stationId: string;
  stationName: string;
  latitude: number;
  longitude: number;
  pm25: number;
  pm10: number;
  no2: number;
}

function sampleRoutePoints(coords: [number, number][], targetSegments = 16): [number, number][] {
  if (coords.length <= targetSegments) return coords;
  const out: [number, number][] = [];
  for (let i = 0; i < targetSegments; i++) {
    const idx = Math.min(
      coords.length - 1,
      Math.round((i / (targetSegments - 1)) * (coords.length - 1)),
    );
    out.push(coords[idx]);
  }
  return out;
}

export async function compareBengaluruRoutes(
  originKey: string,
  destKey: string,
): Promise<RouteComparisonResponse> {
  const origin = resolveLocation(originKey) ?? BENGALURU_CORRIDOR_HUBS[0];
  const destination = resolveLocation(destKey) ?? BENGALURU_CORRIDOR_HUBS[1];

  const [rawRoutes, stationVectors] = await Promise.all([
    fetchOSRMRoutes(origin.latitude, origin.longitude, destination.latitude, destination.longitude),
    Promise.all(
      BENGALURU_STATIONS.map(async (st): Promise<StationLatestVector | null> => {
        const res = await getStationHourlyAirQuality(st);
        const latest = res.hourly[res.hourly.length - 1];
        if (!latest || latest.pm25 === null) return null;
        return {
          stationId: st.id,
          stationName: st.shortName,
          latitude: st.latitude,
          longitude: st.longitude,
          pm25: latest.pm25,
          pm10: latest.pm10 ?? latest.pm25 * 1.7,
          no2: latest.no2 ?? 28,
        };
      }),
    ),
  ]);

  const activeStations = stationVectors.filter((v): v is StationLatestVector => v !== null);
  const MEASURED_RADIUS_KM = 3.5;

  const alternatives: RouteAlternative[] = rawRoutes.map((route, routeIdx) => {
    const sampled = sampleRoutePoints(route.coordinates, 16);

    const segments: RouteSegmentAnalysis[] = sampled.map(([lat, lon], segIdx) => {
      if (activeStations.length === 0) {
        return {
          index: segIdx,
          latitude: lat,
          longitude: lon,
          nearestStationId: 'unavailable',
          nearestStationName: 'No active stations',
          nearestStationDistanceKm: 99,
          isWithinMeasuredRadius: false,
          estimatedPm25: 0,
          estimatedPm10: 0,
          estimatedNo2: 0,
          estimatedAqi: 0,
        };
      }

      let nearest = activeStations[0];
      let minDist = Infinity;
      let wSum = 0;
      let pm25Sum = 0;
      let pm10Sum = 0;
      let no2Sum = 0;

      for (const st of activeStations) {
        const d = Math.max(0.15, haversineKm(lat, lon, st.latitude, st.longitude));
        if (d < minDist) {
          minDist = d;
          nearest = st;
        }
        const w = 1 / (d * d);
        wSum += w;
        pm25Sum += st.pm25 * w;
        pm10Sum += st.pm10 * w;
        no2Sum += st.no2 * w;
      }

      const estPm25 = Number((pm25Sum / wSum).toFixed(1));
      const estPm10 = Number((pm10Sum / wSum).toFixed(1));
      const estNo2 = Number((no2Sum / wSum).toFixed(1));
      const sub25 = computeSingleSubIndex('PM2.5', estPm25) ?? 0;
      const sub10 = computeSingleSubIndex('PM10', estPm10) ?? 0;
      const subNo2 = computeSingleSubIndex('NO2', estNo2) ?? 0;

      return {
        index: segIdx,
        latitude: Number(lat.toFixed(5)),
        longitude: Number(lon.toFixed(5)),
        nearestStationId: nearest.stationId,
        nearestStationName: nearest.stationName,
        nearestStationDistanceKm: Number(minDist.toFixed(2)),
        isWithinMeasuredRadius: minDist <= MEASURED_RADIUS_KM,
        estimatedPm25: estPm25,
        estimatedPm10: estPm10,
        estimatedNo2: estNo2,
        estimatedAqi: Math.max(sub25, sub10, subNo2),
      };
    });

    const withinCount = segments.filter((s) => s.isWithinMeasuredRadius).length;
    const spatialCoveragePct = segments.length > 0 ? Math.round((withinCount / segments.length) * 100) : 0;
    const meanAqi =
      segments.length > 0
        ? Math.round(segments.reduce((a, s) => a + s.estimatedAqi, 0) / segments.length)
        : 0;
    const peakAqi = segments.length > 0 ? Math.max(...segments.map((s) => s.estimatedAqi)) : 0;
    const meanPm25 =
      segments.length > 0
        ? Number((segments.reduce((a, s) => a + s.estimatedPm25, 0) / segments.length).toFixed(1))
        : 0;

    const uncertaintyLevel: RouteAlternative['uncertaintyLevel'] =
      spatialCoveragePct >= 70 ? 'low' : spatialCoveragePct >= 40 ? 'moderate' : 'high';

    const exposureScore = Number(((meanAqi * route.durationMin) / 60).toFixed(1));

    return {
      id: `route-${routeIdx + 1}`,
      label: routeIdx === 0 ? 'Primary Arterial Route' : `Alternative Corridor ${routeIdx}`,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      geometrySource: route.geometrySource,
      coordinates: route.coordinates,
      meanEstimatedAqi: meanAqi,
      peakEstimatedAqi: peakAqi,
      meanEstimatedPm25: meanPm25,
      spatialCoveragePct,
      uncertaintyLevel,
      exposureScore,
      isLowerExposureOption: false,
      segments,
    };
  });

  if (alternatives.length > 0) {
    const minExp = Math.min(...alternatives.map((a) => a.exposureScore));
    for (const alt of alternatives) {
      if (alt.exposureScore === minExp) {
        alt.isLowerExposureOption = true;
        break;
      }
    }
  }

  return {
    origin: { name: origin.name, latitude: origin.latitude, longitude: origin.longitude },
    destination: {
      name: destination.name,
      latitude: destination.latitude,
      longitude: destination.longitude,
    },
    generatedAt: new Date().toISOString(),
    dataClassification: 'idw_interpolated_estimate',
    coverageNote:
      'Route exposure values are Inverse-Distance-Weighted (IDW) spatial estimates derived from active monitoring stations. Segments >3.5 km from a station carry elevated spatial uncertainty.',
    alternatives,
  };
}
