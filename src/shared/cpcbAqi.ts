import type {
  AqiCategory,
  HourlyAirQualityPoint,
  PollutantKey,
  PollutantSubIndex,
} from './types.ts';

interface BreakpointRow {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
  category: AqiCategory;
}

// Official India CPCB National Air Quality Index (NAQI) Breakpoints
// Units: PM2.5 (ug/m3, 24h), PM10 (ug/m3, 24h), NO2 (ug/m3, 24h),
// SO2 (ug/m3, 24h), CO (mg/m3, 8h), O3 (ug/m3, 8h)
const CPCB_BREAKPOINTS: Record<PollutantKey, BreakpointRow[]> = {
  'PM2.5': [
    { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50, category: 'Good' },
    { cLow: 30, cHigh: 60, iLow: 51, iHigh: 100, category: 'Satisfactory' },
    { cLow: 60, cHigh: 90, iLow: 101, iHigh: 200, category: 'Moderate' },
    { cLow: 90, cHigh: 120, iLow: 201, iHigh: 300, category: 'Poor' },
    { cLow: 120, cHigh: 250, iLow: 301, iHigh: 400, category: 'Very Poor' },
    { cLow: 250, cHigh: 500, iLow: 401, iHigh: 500, category: 'Severe' },
  ],
  PM10: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50, category: 'Good' },
    { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100, category: 'Satisfactory' },
    { cLow: 100, cHigh: 250, iLow: 101, iHigh: 200, category: 'Moderate' },
    { cLow: 250, cHigh: 350, iLow: 201, iHigh: 300, category: 'Poor' },
    { cLow: 350, cHigh: 430, iLow: 301, iHigh: 400, category: 'Very Poor' },
    { cLow: 430, cHigh: 600, iLow: 401, iHigh: 500, category: 'Severe' },
  ],
  NO2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50, category: 'Good' },
    { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100, category: 'Satisfactory' },
    { cLow: 80, cHigh: 180, iLow: 101, iHigh: 200, category: 'Moderate' },
    { cLow: 180, cHigh: 280, iLow: 201, iHigh: 300, category: 'Poor' },
    { cLow: 280, cHigh: 400, iLow: 301, iHigh: 400, category: 'Very Poor' },
    { cLow: 400, cHigh: 800, iLow: 401, iHigh: 500, category: 'Severe' },
  ],
  SO2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50, category: 'Good' },
    { cLow: 40, cHigh: 80, iLow: 51, iHigh: 100, category: 'Satisfactory' },
    { cLow: 80, cHigh: 380, iLow: 101, iHigh: 200, category: 'Moderate' },
    { cLow: 380, cHigh: 800, iLow: 201, iHigh: 300, category: 'Poor' },
    { cLow: 800, cHigh: 1600, iLow: 301, iHigh: 400, category: 'Very Poor' },
    { cLow: 1600, cHigh: 2400, iLow: 401, iHigh: 500, category: 'Severe' },
  ],
  CO: [
    { cLow: 0, cHigh: 1.0, iLow: 0, iHigh: 50, category: 'Good' },
    { cLow: 1.0, cHigh: 2.0, iLow: 51, iHigh: 100, category: 'Satisfactory' },
    { cLow: 2.0, cHigh: 10.0, iLow: 101, iHigh: 200, category: 'Moderate' },
    { cLow: 10.0, cHigh: 17.0, iLow: 201, iHigh: 300, category: 'Poor' },
    { cLow: 17.0, cHigh: 34.0, iLow: 301, iHigh: 400, category: 'Very Poor' },
    { cLow: 34.0, cHigh: 50.0, iLow: 401, iHigh: 500, category: 'Severe' },
  ],
  O3: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50, category: 'Good' },
    { cLow: 50, cHigh: 100, iLow: 51, iHigh: 100, category: 'Satisfactory' },
    { cLow: 100, cHigh: 168, iLow: 101, iHigh: 200, category: 'Moderate' },
    { cLow: 168, cHigh: 208, iLow: 201, iHigh: 300, category: 'Poor' },
    { cLow: 208, cHigh: 748, iLow: 301, iHigh: 400, category: 'Very Poor' },
    { cLow: 748, cHigh: 1000, iLow: 401, iHigh: 500, category: 'Severe' },
  ],
};

const POLLUTANT_META: Record<
  PollutantKey,
  {
    label: string;
    unit: string;
    windowHours: 24 | 8;
    minValidHours: number;
    healthNote: string;
    typicalSources: string;
  }
> = {
  'PM2.5': {
    label: 'Fine Particulate Matter (PM2.5)',
    unit: 'µg/m³',
    windowHours: 24,
    minValidHours: 16,
    healthNote: 'Penetrates deep into alveolar lung tissue and bloodstream.',
    typicalSources: 'Vehicle exhaust, diesel generators, biomass burning, secondary aerosols.',
  },
  PM10: {
    label: 'Coarse Particulate Matter (PM10)',
    unit: 'µg/m³',
    windowHours: 24,
    minValidHours: 16,
    healthNote: 'Irritates upper airways and exacerbates bronchial sensitivity.',
    typicalSources: 'Road dust resuspension, construction corridors, tire/brake wear.',
  },
  NO2: {
    label: 'Nitrogen Dioxide (NO₂)',
    unit: 'µg/m³',
    windowHours: 24,
    minValidHours: 16,
    healthNote: 'Increases airway inflammation and reduces respiratory immunity.',
    typicalSources: 'Urban vehicular combustion, peak traffic junctions, thermal exhaust.',
  },
  SO2: {
    label: 'Sulphur Dioxide (SO₂)',
    unit: 'µg/m³',
    windowHours: 24,
    minValidHours: 16,
    healthNote: 'Triggers bronchoconstriction in sensitive individuals.',
    typicalSources: 'Industrial boilers, sulphur-bearing fuel combustion, diesel DG sets.',
  },
  CO: {
    label: 'Carbon Monoxide (CO)',
    unit: 'mg/m³',
    windowHours: 8,
    minValidHours: 6,
    healthNote: 'Reduces oxygen transport capacity in hemoglobin.',
    typicalSources: 'Idling traffic queues, incomplete combustion engines.',
  },
  O3: {
    label: 'Ground-Level Ozone (O₃)',
    unit: 'µg/m³',
    windowHours: 8,
    minValidHours: 6,
    healthNote: 'Photochemical oxidant causing chest tightness during afternoon peaks.',
    typicalSources: 'Sunlight-driven reactions of NOₓ and VOCs during warm afternoons.',
  },
};

export function categorizeAqi(aqi: number | null): AqiCategory {
  if (aqi === null || Number.isNaN(aqi)) return 'Unavailable';
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Satisfactory';
  if (aqi <= 200) return 'Moderate';
  if (aqi <= 300) return 'Poor';
  if (aqi <= 400) return 'Very Poor';
  return 'Severe';
}

export function computeSingleSubIndex(
  pollutant: PollutantKey,
  concentration: number | null,
): number | null {
  if (concentration === null || Number.isNaN(concentration) || concentration < 0) {
    return null;
  }
  const rows = CPCB_BREAKPOINTS[pollutant];
  for (const row of rows) {
    if (concentration <= row.cHigh) {
      const spanC = row.cHigh - row.cLow;
      const spanI = row.iHigh - row.iLow;
      const value = spanC === 0 ? row.iLow : ((concentration - row.cLow) / spanC) * spanI + row.iLow;
      return Math.round(value);
    }
  }
  return 500;
}

export function getPrecautionsForCategory(category: AqiCategory): string[] {
  switch (category) {
    case 'Good':
      return [
        'Air quality poses minimal risk for routine outdoor activity.',
        'Natural cross-ventilation indoors is favorable during clear wind windows.',
      ];
    case 'Satisfactory':
      return [
        'Generally acceptable for most people; unusually sensitive groups should monitor symptoms.',
        'Schedule vigorous outdoor exercise away from peak traffic junctions.',
      ];
    case 'Moderate':
      return [
        'People with asthma, heart disease, children, and older adults should reduce prolonged outdoor exertion.',
        'Prefer arterial corridors with lower traffic density and close roadside windows during rush hours.',
      ];
    case 'Poor':
      return [
        'Limit prolonged outdoor exertion; wear a well-fitted N95/FFP2 respirator along heavy traffic corridors.',
        'Run indoor HEPA filtration if available and keep outdoor air intake restricted during stagnation.',
      ];
    case 'Very Poor':
      return [
        'Avoid strenuous outdoor activity, especially during early morning inversion and late evening traffic.',
        'Sensitive groups should remain indoors with active air purification and monitor respiratory comfort.',
      ];
    case 'Severe':
      return [
        'Avoid all non-essential outdoor physical exertion.',
        'Keep windows sealed, operate indoor filtration continuously, and follow local medical advisories.',
      ];
    default:
      return [
        'Insufficient validated hourly data to compute an overall CPCB AQI index.',
        'Inspect individual valid pollutant sub-indices and station measurement completeness below.',
      ];
  }
}

export function computeCpcbStationAqi(hourlySeries: HourlyAirQualityPoint[]): {
  calculationStatus: 'computed' | 'insufficient_data';
  aqi: number | null;
  category: AqiCategory;
  dominantPollutant: PollutantKey | null;
  dominantSubIndex: number | null;
  dominantReason: string | null;
  subIndices: PollutantSubIndex[];
  validPollutantCount: number;
  completenessPercent: number;
  methodologyNote: string;
} {
  // Use most recent 24 hours (and 8 hours for CO, O3) from sorted ascending hourlySeries
  const sorted = [...hourlySeries].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );
  const last24 = sorted.slice(-24);
  const last8 = sorted.slice(-8);

  const extractField = (
    rows: HourlyAirQualityPoint[],
    field: keyof HourlyAirQualityPoint,
  ): number[] =>
    rows
      .map((r) => r[field])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);

  const specs: Array<{
    key: PollutantKey;
    rows: HourlyAirQualityPoint[];
    field: keyof HourlyAirQualityPoint;
  }> = [
    { key: 'PM2.5', rows: last24, field: 'pm25' },
    { key: 'PM10', rows: last24, field: 'pm10' },
    { key: 'NO2', rows: last24, field: 'no2' },
    { key: 'SO2', rows: last24, field: 'so2' },
    { key: 'CO', rows: last8, field: 'coMgM3' },
    { key: 'O3', rows: last8, field: 'o3' },
  ];

  const subIndices: PollutantSubIndex[] = specs.map(({ key, rows, field }) => {
    const meta = POLLUTANT_META[key];
    const values = extractField(rows, field);
    const validHours = values.length;
    const isValidForAqi = validHours >= meta.minValidHours;
    const meanConcentration =
      validHours > 0
        ? Number((values.reduce((acc, v) => acc + v, 0) / validHours).toFixed(key === 'CO' ? 2 : 1))
        : null;
    const latestRaw = rows.length > 0 ? rows[rows.length - 1][field] : null;
    const latestConcentration =
      typeof latestRaw === 'number' && Number.isFinite(latestRaw)
        ? Number(latestRaw.toFixed(key === 'CO' ? 2 : 1))
        : null;

    const subIndex = isValidForAqi ? computeSingleSubIndex(key, meanConcentration) : null;

    return {
      pollutant: key,
      label: meta.label,
      unit: meta.unit,
      averagingWindowHours: meta.windowHours,
      validHours,
      requiredHours: meta.minValidHours,
      meanConcentration,
      latestConcentration,
      subIndex,
      category: categorizeAqi(subIndex),
      isValidForAqi,
      contributionPercent: null,
      healthNote: meta.healthNote,
      typicalSources: meta.typicalSources,
    };
  });

  const validSubIndices = subIndices.filter(
    (s): s is PollutantSubIndex & { subIndex: number } => s.isValidForAqi && s.subIndex !== null,
  );

  const hasPm = validSubIndices.some((s) => s.pollutant === 'PM2.5' || s.pollutant === 'PM10');
  const validPollutantCount = validSubIndices.length;

  const totalRequiredSlots = subIndices.reduce((acc, s) => acc + s.averagingWindowHours, 0);
  const totalValidSlots = subIndices.reduce((acc, s) => acc + s.validHours, 0);
  const completenessPercent =
    totalRequiredSlots > 0 ? Math.round((totalValidSlots / totalRequiredSlots) * 100) : 0;

  // Compute proportional contribution share across valid sub-indices
  const subIndexSum = validSubIndices.reduce((acc, s) => acc + s.subIndex, 0);
  for (const item of subIndices) {
    if (item.subIndex !== null && subIndexSum > 0) {
      item.contributionPercent = Math.round((item.subIndex / subIndexSum) * 100);
    }
  }

  if (validPollutantCount < 3 || !hasPm) {
    return {
      calculationStatus: 'insufficient_data',
      aqi: null,
      category: 'Unavailable',
      dominantPollutant: null,
      dominantSubIndex: null,
      dominantReason:
        'CPCB NAQI requires at least 3 valid pollutant sub-indices (including PM2.5 or PM10) meeting minimum averaging completeness.',
      subIndices,
      validPollutantCount,
      completenessPercent,
      methodologyNote:
        'CPCB National AQI (24h mean >=16h for PM2.5/PM10/NO2/SO2; 8h mean >=6h for CO/O3). Overall AQI withheld due to insufficient completeness.',
    };
  }

  // Dominant pollutant MUST be selected by highest valid pollutant sub-index, NEVER raw concentration
  const dominant = [...validSubIndices].sort((a, b) => b.subIndex - a.subIndex)[0];
  const aqi = dominant.subIndex;
  const category = categorizeAqi(aqi);

  return {
    calculationStatus: 'computed',
    aqi,
    category,
    dominantPollutant: dominant.pollutant,
    dominantSubIndex: dominant.subIndex,
    dominantReason: `${dominant.pollutant} holds the highest validated CPCB sub-index (${dominant.subIndex}) across its ${dominant.averagingWindowHours}h averaging window (${dominant.meanConcentration} ${dominant.unit}), setting the station AQI to ${aqi} (${category}).`,
    subIndices,
    validPollutantCount,
    completenessPercent,
    methodologyNote:
      'Calculated per India CPCB National AQI: max valid sub-index across 24h (PM2.5, PM10, NO2, SO2) and 8h (CO, O3) averaging windows.',
  };
}
