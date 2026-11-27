import { useState } from 'react';
import { formatTimestampIST, getCategoryStyles } from '../lib/aqiStyling.ts';
import type {
  ForecastPoint,
  HourlyAirQualityPoint,
  PollutantSubIndex,
} from '../shared/types.ts';

export function SubIndexBarChart({
  subIndices,
  dominantPollutant,
}: {
  subIndices: PollutantSubIndex[];
  dominantPollutant: string | null;
}) {
  const maxVal = Math.max(
    120,
    ...subIndices.map((s) => s.subIndex ?? 0),
  );

  return (
    <div className="space-y-3">
      {subIndices.map((item) => {
        const val = item.subIndex;
        const pct = val !== null ? Math.min(100, Math.max(2, (val / maxVal) * 100)) : 0;
        const styles = getCategoryStyles(item.category);
        const isDominant = item.pollutant === dominantPollutant;

        return (
          <div key={item.pollutant} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {item.pollutant}
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {item.averagingWindowHours}h window ({item.validHours}/{item.averagingWindowHours}h valid)
                </span>
                {isDominant && (
                  <>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="font-medium text-cyan-700 dark:text-cyan-400">
                      Dominant sub-index
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                <span className="text-slate-500 dark:text-slate-400">
                  {item.meanConcentration !== null ? `${item.meanConcentration} ${item.unit}` : 'Unavailable'}
                </span>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">|</span>
                <span className={`font-semibold w-10 text-right ${styles.text}`}>
                  {val !== null ? val : '—'}
                </span>
              </div>
            </div>
            <div className="h-2.5 w-full bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden relative">
              {val !== null ? (
                <div
                  className="h-full transition-all duration-300 rounded-sm"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: styles.hex,
                  }}
                />
              ) : (
                <div className="h-full w-full bg-slate-200/60 dark:bg-slate-800/80" />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function HistoricalTrendChart({
  points,
  activePollutants,
}: {
  points: HourlyAirQualityPoint[];
  activePollutants: Array<'pm25' | 'pm10' | 'no2' | 'o3'>;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center border border-slate-200 dark:border-slate-800 rounded-lg text-sm text-slate-500 dark:text-slate-400">
        No hourly observations returned for this window.
      </div>
    );
  }

  const width = 880;
  const height = 270;
  const pad = { top: 18, right: 20, bottom: 32, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const seriesMeta: Record<
    'pm25' | 'pm10' | 'no2' | 'o3',
    { label: string; color: string }
  > = {
    pm25: { label: 'PM2.5', color: '#0891B2' },
    pm10: { label: 'PM10', color: '#D97706' },
    no2: { label: 'NO₂', color: '#2563EB' },
    o3: { label: 'O₃', color: '#059669' },
  };

  let maxVal = 40;
  for (const p of points) {
    for (const key of activePollutants) {
      const v = p[key];
      if (typeof v === 'number' && v > maxVal) maxVal = v;
    }
  }
  maxVal = Math.ceil(maxVal / 20) * 20;

  const xFor = (i: number) =>
    pad.left + (points.length <= 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const yFor = (val: number) => pad.top + plotH - (val / maxVal) * plotH;

  const buildPath = (key: 'pm25' | 'pm10' | 'no2' | 'o3') => {
    let d = '';
    let drawing = false;
    points.forEach((p, idx) => {
      const val = p[key];
      if (val === null) {
        drawing = false;
        return;
      }
      const x = xFor(idx).toFixed(1);
      const y = yFor(val).toFixed(1);
      d += `${drawing ? 'L' : 'M'}${x},${y} `;
      drawing = true;
    });
    return d;
  };

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));
  const hoveredPoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums min-h-[24px]">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300">
          {activePollutants.map((key) => (
            <span key={key} className="inline-flex items-center gap-1.5">
              <span
                className="w-3 h-0.5 inline-block"
                style={{ backgroundColor: seriesMeta[key].color }}
              />
              {seriesMeta[key].label}
            </span>
          ))}
        </div>
        {hoveredPoint ? (
          <div className="text-slate-700 dark:text-slate-200 flex flex-wrap items-center gap-3">
            <span className="text-slate-500 dark:text-slate-400">
              {formatTimestampIST(hoveredPoint.timestamp)}
            </span>
            {activePollutants.map((key) => (
              <span key={key}>
                {seriesMeta[key].label}:{' '}
                <strong>
                  {hoveredPoint[key] !== null ? `${hoveredPoint[key]?.toFixed(1)}` : '—'}
                </strong>{' '}
                µg/m³
              </span>
            ))}
          </div>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">
            Hover across chart to inspect exact hourly measurements
          </span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[540px] cursor-crosshair select-none"
          role="img"
          aria-label="Hourly pollutant concentration history chart"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const norm = Math.min(1, Math.max(0, (relX - pad.left) / plotW));
            setHoverIdx(Math.round(norm * (points.length - 1)));
          }}
        >
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {activePollutants.map((key) => (
            <path
              key={key}
              d={buildPath(key)}
              fill="none"
              stroke={seriesMeta[key].color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* X-axis edge timestamps */}
          {[0, Math.floor((points.length - 1) / 2), points.length - 1].map((idx) => (
            <text
              key={idx}
              x={xFor(idx)}
              y={height - 8}
              textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
              className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
            >
              {formatTimestampIST(points[idx].timestamp).replace(' IST', '')}
            </text>
          ))}

          {hoverIdx !== null && (
            <g>
              <line
                x1={xFor(hoverIdx)}
                y1={pad.top}
                x2={xFor(hoverIdx)}
                y2={height - pad.bottom}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              {activePollutants.map((key) => {
                const val = points[hoverIdx][key];
                if (val === null) return null;
                return (
                  <circle
                    key={key}
                    cx={xFor(hoverIdx)}
                    cy={yFor(val)}
                    r={4}
                    fill={seriesMeta[key].color}
                    stroke="#FFFFFF"
                    strokeWidth={1.5}
                  />
                );
              })}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

export function ForecastBandChart({
  recentObserved,
  forecast,
}: {
  recentObserved: HourlyAirQualityPoint[];
  forecast: ForecastPoint[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const obsSlice = recentObserved.slice(-24).filter((p) => p.pm25 !== null);
  const totalLen = obsSlice.length + forecast.length;
  if (totalLen === 0 || forecast.length === 0) {
    return null;
  }

  const width = 880;
  const height = 270;
  const pad = { top: 20, right: 20, bottom: 32, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  let maxVal = 40;
  for (const p of obsSlice) {
    if (p.pm25 !== null && p.pm25 > maxVal) maxVal = p.pm25;
  }
  for (const f of forecast) {
    if (f.upper90Pm25 > maxVal) maxVal = f.upper90Pm25;
  }
  maxVal = Math.ceil(maxVal / 20) * 20;

  const xFor = (i: number) =>
    pad.left + (totalLen <= 1 ? plotW / 2 : (i / (totalLen - 1)) * plotW);
  const yFor = (v: number) => pad.top + plotH - (v / maxVal) * plotH;

  const obsPath = obsSlice
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(p.pm25!).toFixed(1)}`)
    .join(' ');

  const fcStartIdx = Math.max(0, obsSlice.length - 1);
  const anchorVal = obsSlice.length > 0 ? obsSlice[obsSlice.length - 1].pm25! : forecast[0].predictedPm25;

  const fcLinePts = [
    { idx: fcStartIdx, val: anchorVal },
    ...forecast.map((f, i) => ({ idx: obsSlice.length + i, val: f.predictedPm25 })),
  ];
  const fcPath = fcLinePts
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${xFor(pt.idx).toFixed(1)},${yFor(pt.val).toFixed(1)}`)
    .join(' ');

  // 90% confidence ribbon polygon
  const upperCoords = forecast.map(
    (f, i) => `${xFor(obsSlice.length + i).toFixed(1)},${yFor(f.upper90Pm25).toFixed(1)}`,
  );
  const lowerCoords = [...forecast]
    .reverse()
    .map((f, i) => {
      const origIdx = forecast.length - 1 - i;
      return `${xFor(obsSlice.length + origIdx).toFixed(1)},${yFor(f.lower90Pm25).toFixed(1)}`;
    });
  const bandPath = `M${xFor(fcStartIdx).toFixed(1)},${yFor(anchorVal).toFixed(1)} L${upperCoords.join(' L')} L${lowerCoords.join(' L')} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxVal * t));
  const splitX = xFor(fcStartIdx);

  const hoverIsForecast = hoverIdx !== null && hoverIdx >= obsSlice.length;
  const hoverFc = hoverIsForecast ? forecast[hoverIdx! - obsSlice.length] : null;
  const hoverObs = hoverIdx !== null && !hoverIsForecast ? obsSlice[hoverIdx] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums min-h-[24px]">
        <div className="flex items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-cyan-600 inline-block" />
            Observed PM2.5 (Last 24h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-blue-600 inline-block" />
            ML Projected PM2.5 (+24h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 bg-blue-500/20 border border-blue-500/40 inline-block" />
            90% Prediction Interval
          </span>
        </div>

        {hoverFc ? (
          <div className="text-slate-800 dark:text-slate-200 flex items-center gap-3">
            <span className="text-blue-600 dark:text-blue-400">
              +{hoverFc.horizonHour}h ({formatTimestampIST(hoverFc.timestamp)})
            </span>
            <span>
              Projected PM2.5: <strong>{hoverFc.predictedPm25}</strong> µg/m³
            </span>
            <span className="text-slate-500">
              90% PI: [{hoverFc.lower90Pm25} – {hoverFc.upper90Pm25}]
            </span>
            <span>
              Proj. AQI: <strong>{hoverFc.projectedAqi}</strong> ({hoverFc.projectedCategory})
            </span>
          </div>
        ) : hoverObs ? (
          <div className="text-slate-800 dark:text-slate-200 flex items-center gap-3">
            <span className="text-slate-500">{formatTimestampIST(hoverObs.timestamp)}</span>
            <span>
              Observed PM2.5: <strong>{hoverObs.pm25}</strong> µg/m³
            </span>
          </div>
        ) : (
          <span className="text-slate-400">Hover to inspect observed vs projected trajectory</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto min-w-[540px] cursor-crosshair select-none"
          role="img"
          aria-label="24-hour ML PM2.5 forecast with 90% prediction interval"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = ((e.clientX - rect.left) / rect.width) * width;
            const norm = Math.min(1, Math.max(0, (relX - pad.left) / plotW));
            setHoverIdx(Math.round(norm * (totalLen - 1)));
          }}
        >
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={width - pad.right}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeWidth={1}
                />
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <path d={bandPath} fill="rgba(37, 99, 235, 0.14)" />
          <path d={obsPath} fill="none" stroke="#0891B2" strokeWidth={2.2} />
          <path d={fcPath} fill="none" stroke="#2563EB" strokeWidth={2.2} strokeDasharray="5 4" />

          <line
            x1={splitX}
            y1={pad.top}
            x2={splitX}
            y2={height - pad.bottom}
            className="stroke-slate-400 dark:stroke-slate-500"
            strokeWidth={1}
          />
          <text
            x={splitX + 6}
            y={pad.top + 11}
            className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
          >
            Forecast Start
          </text>

          {hoverIdx !== null && (
            <line
              x1={xFor(hoverIdx)}
              y1={pad.top}
              x2={xFor(hoverIdx)}
              y2={height - pad.bottom}
              className="stroke-slate-400"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}
        </svg>
      </div>
    </div>
  );
}
