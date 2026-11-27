import { useEffect, useState } from 'react';
import { api, type StationSummaryRow } from '../lib/apiClient.ts';
import { formatClassificationLabel, getCategoryStyles } from '../lib/aqiStyling.ts';
import type { AirQualityHistoryResponse, MonitoringStation } from '../shared/types.ts';
import { HistoricalTrendChart } from './PrecisionCharts.tsx';
import { RoutesView } from './RoutesView.tsx';

interface RealTimeAnalyticsViewProps {
  stations: MonitoringStation[];
  summaries: StationSummaryRow[];
  selectedStationId: string;
  onSelectStation: (id: string) => void;
}

type AnalyticsSubTab = 'trends' | 'routes';

export function RealTimeAnalyticsView({
  stations,
  summaries,
  selectedStationId,
  onSelectStation,
}: RealTimeAnalyticsViewProps) {
  const [subTab, setSubTab] = useState<AnalyticsSubTab>('trends');
  const [hours, setHours] = useState<24 | 72 | 168>(72);
  const [activeSeries, setActiveSeries] = useState<Array<'pm25' | 'pm10' | 'no2' | 'o3'>>([
    'pm25',
    'pm10',
  ]);
  const [history, setHistory] = useState<AirQualityHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .getAirQualityHistory(selectedStationId, hours)
      .then((res) => {
        if (!cancelled) setHistory(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load hourly analytics');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStationId, hours]);

  const toggleSeries = (key: 'pm25' | 'pm10' | 'no2' | 'o3') => {
    setActiveSeries((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return [...prev, key];
    });
  };

  return (
    <div className="space-y-6">
      {/* Section Header & Sub-View Switcher */}
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Real-Time Analytics
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Hourly pollutant telemetry, cross-station dispersion comparisons, and spatial route exposure
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSubTab('trends')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'trends'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Station Trends & Matrix
            </button>
            <button
              type="button"
              onClick={() => setSubTab('routes')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                subTab === 'routes'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Corridor Route Exposure
            </button>
          </div>
        </div>
      </div>

      {subTab === 'routes' ? (
        <RoutesView summaries={summaries} />
      ) : (
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pb-8 space-y-6">
          {error && (
            <div role="alert" className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Hourly Multi-Pollutant Chart */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {history ? formatClassificationLabel(history.dataClassification) : 'Hourly Analysis'} ·{' '}
                  {history?.provider ?? 'Open-Meteo CAMS'}
                </div>
                <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Multi-Pollutant Hourly Trajectory ({hours}h)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Station for real-time analytics"
                  value={selectedStationId}
                  onChange={(e) => onSelectStation(e.target.value)}
                  className="h-9 px-3 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {stations.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {([24, 72, 168] as const).map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHours(h)}
                      className={`px-2.5 py-1 text-xs font-mono font-medium rounded-md transition-colors ${
                        hours === h
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {h}h
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { key: 'pm25', label: 'PM2.5' },
                      { key: 'pm10', label: 'PM10' },
                      { key: 'no2', label: 'NO₂' },
                      { key: 'o3', label: 'O₃' },
                    ] as const
                  ).map((item) => {
                    const active = activeSeries.includes(item.key);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => toggleSeries(item.key)}
                        className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md border transition-colors ${
                          active
                            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {loading ? (
              <div className="h-64 flex items-center justify-center text-sm text-slate-500">
                Loading hourly observations...
              </div>
            ) : history ? (
              <>
                <HistoricalTrendChart points={history.points} activePollutants={activeSeries} />
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  <span>
                    Completeness: {history.completenessPercent}% ({history.hoursAvailable}/{history.hoursRequested}h available · {history.missingHours} missing)
                  </span>
                  <span>{history.attribution}</span>
                </div>
              </>
            ) : null}
          </section>

          {/* Cross-Station Snapshot Comparison */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Station-to-Station Live Pollutant Comparison
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Individual monitoring stations evaluated independently without cross-station averaging.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 font-medium">Station</th>
                    <th className="py-2.5 font-medium">Zone</th>
                    <th className="py-2.5 font-medium text-right">CPCB AQI</th>
                    <th className="py-2.5 font-medium text-right">PM2.5</th>
                    <th className="py-2.5 font-medium text-right">PM10</th>
                    <th className="py-2.5 font-medium text-right">NO₂</th>
                    <th className="py-2.5 font-medium text-right">Wind</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {summaries.map((row) => {
                    const st = getCategoryStyles(row.category);
                    const isSel = row.station.id === selectedStationId;
                    return (
                      <tr
                        key={row.station.id}
                        onClick={() => onSelectStation(row.station.id)}
                        className={`h-11 cursor-pointer transition-colors ${
                          isSel
                            ? 'bg-cyan-50/70 dark:bg-cyan-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="font-sans font-medium text-slate-900 dark:text-slate-100 pr-3">
                          {row.station.name}
                        </td>
                        <td className="font-sans text-slate-500 dark:text-slate-400 pr-3">
                          {row.station.zoneType}
                        </td>
                        <td className={`text-right font-semibold pr-3 ${st.text}`}>
                          {row.aqi !== null ? `${row.aqi} · ${row.category}` : 'Unavailable'}
                        </td>
                        <td className="text-right text-slate-700 dark:text-slate-300 pr-3">
                          {row.pm25 !== null ? `${row.pm25.toFixed(1)} µg/m³` : '—'}
                        </td>
                        <td className="text-right text-slate-700 dark:text-slate-300 pr-3">
                          {row.pm10 !== null ? `${row.pm10.toFixed(1)} µg/m³` : '—'}
                        </td>
                        <td className="text-right text-slate-700 dark:text-slate-300 pr-3">
                          {row.no2 !== null ? `${row.no2.toFixed(1)} µg/m³` : '—'}
                        </td>
                        <td className="text-right text-slate-500 dark:text-slate-400">
                          {row.windSpeedKmh !== null ? `${row.windSpeedKmh.toFixed(1)} km/h` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
