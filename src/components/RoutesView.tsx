import { useEffect, useState } from 'react';
import { ArrowRight, Navigation } from 'lucide-react';
import { api, type CorridorHub, type StationSummaryRow } from '../lib/apiClient.ts';
import { formatClassificationLabel, getCategoryStyles } from '../lib/aqiStyling.ts';
import type { RouteComparisonResponse } from '../shared/types.ts';

interface RoutesViewProps {
  summaries: StationSummaryRow[];
}

export function RoutesView({ summaries }: RoutesViewProps) {
  const [hubs, setHubs] = useState<CorridorHub[]>([]);
  const [origin, setOrigin] = useState('koramangala');
  const [destination, setDestination] = useState('whitefield');
  const [comparison, setComparison] = useState<RouteComparisonResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>('route-1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getRouteHubs()
      .then((res) => setHubs(res.hubs))
      .catch(() => {});
  }, []);

  const runComparison = async (orig = origin, dest = destination) => {
    if (orig === dest) {
      setError('Select two distinct corridor locations to compare routes.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.compareRoutes(orig, dest);
      setComparison(res);
      const best = res.alternatives.find((a) => a.isLowerExposureOption) ?? res.alternatives[0];
      if (best) setSelectedRouteId(best.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compute route comparison');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runComparison('koramangala', 'whitefield');
  }, []);

  // Project lat/lon to SVG map box [77.49..77.76], [12.83..13.06]
  const minLon = 77.49;
  const maxLon = 77.76;
  const minLat = 12.83;
  const maxLat = 13.06;
  const mapW = 720;
  const mapH = 440;

  const project = (lat: number, lon: number) => ({
    x: ((lon - minLon) / (maxLon - minLon)) * mapW,
    y: mapH - ((lat - minLat) / (maxLat - minLat)) * mapH,
  });

  // 3.5 km radius in SVG pixels (approx 0.0315 deg)
  const radiusPx = (0.0315 / (maxLon - minLon)) * mapW;

  const activeRoute =
    comparison?.alternatives.find((a) => a.id === selectedRouteId) ??
    comparison?.alternatives[0] ??
    null;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Pollution-Aware Route Intelligence
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {comparison ? formatClassificationLabel(comparison.dataClassification) : 'IDW Spatial Estimate'} · Evaluates station proximity coverage & route exposure uncertainty
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Route origin"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                From: {h.name}
              </option>
            ))}
          </select>

          <ArrowRight className="w-4 h-4 text-slate-400 hidden sm:block" />

          <select
            aria-label="Route destination"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="h-10 px-3 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {hubs.map((h) => (
              <option key={h.id} value={h.id}>
                To: {h.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => runComparison()}
            disabled={loading}
            className="h-10 px-4 text-sm font-medium bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
          >
            <Navigation className="w-4 h-4" />
            {loading ? 'Analyzing...' : 'Compare Corridors'}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Spatial Coverage Map */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Bengaluru Spatial Corridor & Station 3.5 km Coverage Radii</span>
            <span className="font-mono">IDW Interpolation</span>
          </div>

          <div className="w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950">
            <svg
              viewBox={`0 0 ${mapW} ${mapH}`}
              className="w-full h-auto block"
              role="img"
              aria-label="Bengaluru route exposure and station coverage map"
            >
              {/* Coordinate Grid */}
              {[0.25, 0.5, 0.75].map((t) => (
                <g key={t}>
                  <line
                    x1={mapW * t}
                    y1={0}
                    x2={mapW * t}
                    y2={mapH}
                    stroke="rgba(148,163,184,0.12)"
                  />
                  <line
                    x1={0}
                    y1={mapH * t}
                    x2={mapW}
                    y2={mapH * t}
                    stroke="rgba(148,163,184,0.12)"
                  />
                </g>
              ))}

              {/* 3.5 km Station Measurement Radii */}
              {summaries.map((s) => {
                const pt = project(s.station.latitude, s.station.longitude);
                const col = getCategoryStyles(s.category).hex;
                return (
                  <g key={s.station.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={radiusPx}
                      fill={col}
                      fillOpacity={0.08}
                      stroke={col}
                      strokeOpacity={0.35}
                      strokeDasharray="4 4"
                    />
                  </g>
                );
              })}

              {/* Alternative Route Polylines */}
              {comparison?.alternatives.map((alt) => {
                const isSelected = alt.id === activeRoute?.id;
                const polyPts = alt.coordinates
                  .map(([lat, lon]) => {
                    const p = project(lat, lon);
                    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  })
                  .join(' ');
                return (
                  <polyline
                    key={alt.id}
                    points={polyPts}
                    fill="none"
                    stroke={alt.isLowerExposureOption ? '#22c55e' : '#38bdf8'}
                    strokeWidth={isSelected ? 4.5 : 2.2}
                    strokeOpacity={isSelected ? 0.95 : 0.45}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="cursor-pointer"
                    onClick={() => setSelectedRouteId(alt.id)}
                  />
                );
              })}

              {/* Segment Markers for Active Route */}
              {activeRoute?.segments.map((seg) => {
                const p = project(seg.latitude, seg.longitude);
                return (
                  <circle
                    key={seg.index}
                    cx={p.x}
                    cy={p.y}
                    r={3.2}
                    fill={seg.isWithinMeasuredRadius ? '#f8fafc' : '#f59e0b'}
                    stroke="#0f172a"
                    strokeWidth={1}
                  />
                );
              })}

              {/* Monitoring Station Nodes */}
              {summaries.map((s) => {
                const pt = project(s.station.latitude, s.station.longitude);
                const col = getCategoryStyles(s.category).hex;
                return (
                  <g key={s.station.id}>
                    <circle cx={pt.x} cy={pt.y} r={5} fill={col} stroke="#0f172a" strokeWidth={1.5} />
                    <text
                      x={pt.x + 8}
                      y={pt.y + 4}
                      className="fill-slate-300 text-[10px] font-mono"
                    >
                      {s.station.shortName} ({s.aqi ?? '—'})
                    </text>
                  </g>
                );
              })}

              {/* Origin & Destination Pins */}
              {comparison && (
                <>
                  {(() => {
                    const o = project(comparison.origin.latitude, comparison.origin.longitude);
                    const d = project(comparison.destination.latitude, comparison.destination.longitude);
                    return (
                      <g>
                        <circle cx={o.x} cy={o.y} r={7} fill="#06b6d4" stroke="#ffffff" strokeWidth={2} />
                        <text x={o.x + 10} y={o.y - 6} className="fill-cyan-300 text-[11px] font-semibold">
                          Origin
                        </text>
                        <circle cx={d.x} cy={d.y} r={7} fill="#f43f5e" stroke="#ffffff" strokeWidth={2} />
                        <text x={d.x + 10} y={d.y - 6} className="fill-rose-300 text-[11px] font-semibold">
                          Destination
                        </text>
                      </g>
                    );
                  })()}
                </>
              )}
            </svg>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {comparison?.coverageNote}
          </p>
        </section>

        {/* Corridor Alternatives & Segment Coverage Table */}
        <section className="lg:col-span-5 space-y-4">
          {comparison?.alternatives.map((alt) => {
            const isSelected = alt.id === activeRoute?.id;
            return (
              <div
                key={alt.id}
                onClick={() => setSelectedRouteId(alt.id)}
                className={`p-5 rounded-xl border cursor-pointer transition-colors ${
                  isSelected
                    ? 'bg-cyan-50/50 dark:bg-cyan-950/30 border-cyan-500 dark:border-cyan-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {alt.label}
                    </h2>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono">
                      {alt.geometrySource === 'osrm_road_network'
                        ? 'OSRM Road Geometry'
                        : 'Corridor Waypoint Fallback'}
                      {alt.isLowerExposureOption && ' · Lower Estimated Exposure'}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {alt.meanEstimatedAqi} AQI
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Peak {alt.peakEstimatedAqi}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400 font-sans">Distance / ETA</div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {alt.distanceKm} km · {alt.durationMin}m
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400 font-sans">Station Coverage</div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {alt.spatialCoveragePct}% (&le;3.5km)
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400 font-sans">Uncertainty</div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5 capitalize">
                      {alt.uncertaintyLevel}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {activeRoute && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Segment Provenance Audit ({activeRoute.label})
              </h3>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-sans">
                      <th className="py-1.5 font-medium">Seg</th>
                      <th className="py-1.5 font-medium">Nearest Station</th>
                      <th className="py-1.5 font-medium text-right">Dist</th>
                      <th className="py-1.5 font-medium text-right">Est. PM2.5</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {activeRoute.segments.map((seg) => (
                      <tr key={seg.index} className="h-8">
                        <td className="text-slate-500">#{seg.index + 1}</td>
                        <td className="font-sans text-slate-800 dark:text-slate-200">
                          {seg.nearestStationName}
                        </td>
                        <td className="text-right text-slate-600 dark:text-slate-400">
                          {seg.nearestStationDistanceKm} km
                        </td>
                        <td className="text-right font-semibold text-slate-900 dark:text-slate-100">
                          {seg.estimatedPm25} µg/m³
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
