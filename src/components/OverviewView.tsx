import { useState } from 'react';
import {
  RefreshCw,
  Compass,
  Wind,
  Droplets,
  Thermometer,
  CloudRain,
  Gauge,
  AlertTriangle,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import {
  formatClassificationLabel,
  formatCompassDirection,
  formatTimestampIST,
  getCategoryStyles,
} from '../lib/aqiStyling.ts';
import type { StationSummaryRow } from '../lib/apiClient.ts';
import type {
  IngestionRunStatus,
  MonitoringStation,
  StationAirQualityResponse,
  WeatherCurrentResponse,
  WeatherHistorySnapshot,
} from '../shared/types.ts';
import { Atmospheric3DView } from './Atmospheric3DView.tsx';
import { SubIndexBarChart } from './PrecisionCharts.tsx';

interface OverviewViewProps {
  stations: MonitoringStation[];
  summaries: StationSummaryRow[];
  selectedStationId: string;
  onSelectStation: (id: string) => void;
  airQuality: StationAirQualityResponse | null;
  weather: WeatherCurrentResponse | null;
  weatherHistory: WeatherHistorySnapshot[];
  ingestionStatuses: IngestionRunStatus[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export function OverviewView({
  stations,
  summaries,
  selectedStationId,
  onSelectStation,
  airQuality,
  weather,
  weatherHistory,
  ingestionStatuses,
  loading,
  error,
  onRefresh,
}: OverviewViewProps) {
  const [expand3D, setExpand3D] = useState(false);
  const categoryStyles = getCategoryStyles(airQuality?.category ?? 'Unavailable');

  if (expand3D) {
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setExpand3D(false)}
          className="absolute top-4 right-4 z-20 px-3.5 py-2 text-xs font-medium bg-slate-900 text-slate-100 border border-slate-700 rounded-lg hover:bg-slate-800 inline-flex items-center gap-1.5"
        >
          <Minimize2 className="w-3.5 h-3.5" />
          Exit Full-Screen 3D
        </button>
        <Atmospheric3DView
          stations={stations}
          summaries={summaries}
          selectedStationId={selectedStationId}
          onSelectStation={onSelectStation}
        />
      </div>
    );
  }

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      {/* Page Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Bengaluru Environmental Overview
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>Station-specific CPCB NAQI</span>
            <span aria-hidden="true">·</span>
            <span>{airQuality?.provider ?? 'Open-Meteo CAMS Air Quality'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Measured {formatTimestampIST(airQuality?.measurementTimestamp ?? null)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="overview-station-selector">
            Select Monitoring Station
          </label>
          <select
            id="overview-station-selector"
            value={selectedStationId}
            onChange={(e) => onSelectStation(e.target.value)}
            className="h-10 px-3 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600"
          >
            {stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name} ({st.zoneType})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="h-10 px-4 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg flex items-center justify-between gap-4 text-sm text-rose-800 dark:text-rose-200"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-md whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Primary Focal Row: Station AQI Hero + Open-Meteo Model Weather */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          {airQuality ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {airQuality.station?.operator ?? 'CPCB'} · {airQuality.station?.zoneType} ·{' '}
                    {formatClassificationLabel(airQuality.dataClassification)}
                  </div>
                  <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {airQuality.station?.name}
                  </h2>
                </div>

                <div className="text-right font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400">
                  <div>Completeness: {airQuality.completenessPercent}%</div>
                  <div>{airQuality.validPollutantCount}/6 valid sub-indices</div>
                </div>
              </div>

              <div className="my-6 flex flex-col sm:flex-row sm:items-end gap-6">
                <div>
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    CPCB National AQI
                  </div>
                  <div className="flex items-baseline gap-3">
                    <span className={`text-5xl sm:text-6xl font-mono font-semibold tabular-nums tracking-tight ${categoryStyles.text}`}>
                      {airQuality.aqi !== null ? airQuality.aqi : 'N/A'}
                    </span>
                    <span className={`text-lg font-semibold ${categoryStyles.text}`}>
                      {airQuality.category}
                    </span>
                  </div>
                </div>

                <div className="sm:pl-6 sm:border-l border-slate-200 dark:border-slate-800 space-y-1">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Dominant Pollutant (Highest Valid Sub-Index)
                  </div>
                  <div className="text-lg font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {airQuality.dominantPollutant
                      ? `${airQuality.dominantPollutant} (Sub-index ${airQuality.dominantSubIndex})`
                      : 'Withheld — Insufficient Data'}
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {airQuality.dominantReason ?? airQuality.methodologyNote}
                </p>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Evidence-Based Precautions
                  </div>
                  <ul className="text-sm text-slate-700 dark:text-slate-300 space-y-1">
                    {airQuality.precautions.map((p, idx) => (
                      <li key={idx}>· {p}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>{airQuality.attribution}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Freshness:{' '}
                    {airQuality.freshnessMinutes !== null
                      ? `${airQuality.freshnessMinutes}m ago`
                      : 'Unknown'}
                    {airQuality.isStale ? ' (Stale fallback)' : ''}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Loading validated station CPCB AQI...
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {weather ? formatClassificationLabel(weather.dataClassification) : 'Model Weather'}
                </div>
                <h2 className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">
                  Meteorological Context
                </h2>
              </div>
              {weather && (
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {weather.cacheHit ? '10m cache' : 'Live fetch'} · {weather.usageTier}
                </span>
              )}
            </div>

            {weather && weather.status !== 'unavailable' ? (
              <div className="mt-5 grid grid-cols-2 gap-4">
                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Thermometer className="w-3.5 h-3.5" />
                    Temperature
                  </div>
                  <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {weather.temperatureC !== null ? `${weather.temperatureC.toFixed(1)} °C` : 'N/A'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {weather.weatherSummary}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Droplets className="w-3.5 h-3.5" />
                    Relative Humidity
                  </div>
                  <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {weather.relativeHumidityPct !== null ? `${Math.round(weather.relativeHumidityPct)} %` : 'N/A'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Hygroscopic aerosol factor
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Wind className="w-3.5 h-3.5" />
                    Wind Speed
                  </div>
                  <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {weather.windSpeedKmh !== null ? `${weather.windSpeedKmh.toFixed(1)} km/h` : 'N/A'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                    <Compass className="w-3 h-3" />
                    {formatCompassDirection(weather.windDirectionDeg)}
                  </div>
                </div>

                <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Gauge className="w-3.5 h-3.5" />
                    Pressure & Rain
                  </div>
                  <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {weather.surfacePressureHpa !== null ? `${Math.round(weather.surfacePressureHpa)} hPa` : 'N/A'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1">
                    <CloudRain className="w-3 h-3" />
                    {weather.precipitationMm !== null ? `${weather.precipitationMm.toFixed(1)} mm` : '0.0 mm'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 p-4 bg-slate-50 dark:bg-slate-800/50 rounded-lg text-sm text-slate-600 dark:text-slate-400">
                {weather?.error ?? 'Model weather conditions currently unavailable.'}
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {weather?.caveat ??
                'Model-based current weather conditions from Open-Meteo, not direct ground-station anemometer observations.'}
            </p>
            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {weather?.attribution ?? 'Open-Meteo.com (CC BY 4.0)'} ·{' '}
              {formatTimestampIST(weather?.measurementTimestamp ?? null)} ·{' '}
              {weatherHistory.length} persisted snapshot(s)
            </div>
          </div>
        </section>
      </div>

      {/* Interactive 3D Bengaluru Atmospheric Twin */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              3D Bengaluru Atmospheric Twin
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Interactive Three.js spatial model of Bengaluru stations, wind-advected aerosol dispersion, and hardware pods. Click any mast to focus.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setExpand3D(true)}
            className="px-3.5 py-2 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Full-Screen 3D
          </button>
        </div>

        <Atmospheric3DView
          stations={stations}
          summaries={summaries}
          selectedStationId={selectedStationId}
          onSelectStation={onSelectStation}
          embedded
        />
      </section>

      {/* Pollutant Intelligence Engine */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Pollutant Sub-Index Intelligence
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              24h averages for PM2.5, PM10, NO₂, SO₂ (min 16h) and 8h averages for CO, O₃ (min 6h). Dominance is determined strictly by highest sub-index.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
            CPCB NAQI Breakpoints
          </span>
        </div>

        {airQuality && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6">
              <SubIndexBarChart
                subIndices={airQuality.subIndices}
                dominantPollutant={airQuality.dominantPollutant}
              />
            </div>

            <div className="lg:col-span-6 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="pb-2.5 font-medium">Pollutant</th>
                    <th className="pb-2.5 font-medium text-right">Window Mean</th>
                    <th className="pb-2.5 font-medium text-right">Latest Hr</th>
                    <th className="pb-2.5 font-medium text-right">Sub-Index</th>
                    <th className="pb-2.5 font-medium text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {airQuality.subIndices.map((s) => {
                    const st = getCategoryStyles(s.category);
                    return (
                      <tr key={s.pollutant} className="h-10">
                        <td className="font-sans">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {s.pollutant}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {s.validHours}/{s.averagingWindowHours}h valid
                          </div>
                        </td>
                        <td className="text-right text-slate-700 dark:text-slate-300">
                          {s.meanConcentration !== null ? `${s.meanConcentration} ${s.unit}` : '—'}
                        </td>
                        <td className="text-right text-slate-500 dark:text-slate-400">
                          {s.latestConcentration !== null ? `${s.latestConcentration} ${s.unit}` : '—'}
                        </td>
                        <td className={`text-right font-semibold ${st.text}`}>
                          {s.subIndex !== null ? `${s.subIndex} (${s.category})` : 'Insufficient'}
                        </td>
                        <td className="text-right text-slate-600 dark:text-slate-300">
                          {s.contributionPercent !== null ? `${s.contributionPercent}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Station Matrix + P0 Ingestion Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Bengaluru Monitoring Network
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Each station is evaluated independently without cross-station mixing. Select a row to inspect.
              </p>
            </div>
          </div>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 font-medium">Station</th>
                  <th className="py-2.5 font-medium">Zone</th>
                  <th className="py-2.5 font-medium text-right">CPCB AQI</th>
                  <th className="py-2.5 font-medium text-right">Dominant</th>
                  <th className="py-2.5 font-medium text-right">PM2.5</th>
                  <th className="py-2.5 font-medium text-right">Temp / Wind</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {summaries.map((row) => {
                  const st = getCategoryStyles(row.category);
                  const active = row.station.id === selectedStationId;
                  return (
                    <tr
                      key={row.station.id}
                      onClick={() => onSelectStation(row.station.id)}
                      className={`h-11 cursor-pointer transition-colors ${
                        active
                          ? 'bg-cyan-50/70 dark:bg-cyan-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="font-medium text-slate-900 dark:text-slate-100 pr-3">
                        {row.station.name}
                      </td>
                      <td className="text-slate-500 dark:text-slate-400 pr-3">
                        {row.station.zoneType}
                      </td>
                      <td className={`text-right font-mono tabular-nums font-semibold pr-3 ${st.text}`}>
                        {row.aqi !== null ? `${row.aqi} · ${row.category}` : 'Unavailable'}
                      </td>
                      <td className="text-right font-mono text-slate-700 dark:text-slate-300 pr-3">
                        {row.dominantPollutant ?? '—'}
                      </td>
                      <td className="text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 pr-3">
                        {row.pm25 !== null ? `${row.pm25.toFixed(1)} µg/m³` : '—'}
                      </td>
                      <td className="text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {row.temperatureC !== null ? `${row.temperatureC.toFixed(1)}°C` : '—'} ·{' '}
                        {row.windSpeedKmh !== null ? `${row.windSpeedKmh.toFixed(0)} km/h` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Data Pipeline Provenance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Latest ingestion attempts tracked separately from last verified success timestamps.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {ingestionStatuses.map((item) => (
              <div key={item.source} className="py-3 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {item.source}
                  </span>
                  <span
                    className={`font-mono ${
                      item.latestStatus === 'success'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : item.latestStatus === 'error'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {item.latestStatus}
                  </span>
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 space-y-0.5">
                  <div>Last attempt: {formatTimestampIST(item.lastAttemptAt)}</div>
                  <div>Last success: {formatTimestampIST(item.lastSuccessAt)}</div>
                  {item.latestError && (
                    <div className="text-rose-600 dark:text-rose-400">Error: {item.latestError}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
