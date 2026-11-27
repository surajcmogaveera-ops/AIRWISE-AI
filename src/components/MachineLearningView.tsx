import { useEffect, useState } from 'react';
import { api } from '../lib/apiClient.ts';
import { formatClassificationLabel, formatTimestampIST, getCategoryStyles } from '../lib/aqiStyling.ts';
import type {
  AirQualityHistoryResponse,
  ForecastResponse,
  MonitoringStation,
} from '../shared/types.ts';
import { ForecastBandChart } from './PrecisionCharts.tsx';

interface MachineLearningViewProps {
  stations: MonitoringStation[];
  selectedStationId: string;
  onSelectStation: (id: string) => void;
}

export function MachineLearningView({
  stations,
  selectedStationId,
  onSelectStation,
}: MachineLearningViewProps) {
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [history, setHistory] = useState<AirQualityHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    Promise.all([
      api.getForecast(selectedStationId),
      api.getAirQualityHistory(selectedStationId, 48),
    ])
      .then(([fcRes, histRes]) => {
        if (cancelled) return;
        setForecast(fcRes);
        setHistory(histRes);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to train and evaluate ML models');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStationId]);

  const winnerMetric = forecast?.modelsEvaluated.find((m) => m.isSelected) ?? null;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Machine Learning Models
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Walk-forward temporal validation (zero data leakage) comparing baseline persistence against autoregressive & diurnal ML models
          </p>
        </div>

        <select
          aria-label="Station for ML model evaluation"
          value={selectedStationId}
          onChange={(e) => onSelectStation(e.target.value)}
          className="h-10 px-3 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
        >
          {stations.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* KPI Summary Strip */}
      {forecast && forecast.status === 'ready' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Selected Production Model</div>
            <div className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
              {forecast.selectedModel}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Holdout Validation RMSE</div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-cyan-700 dark:text-cyan-400">
              {winnerMetric ? `${winnerMetric.rmse} µg/m³` : '—'}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Holdout MAE / R²</div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {winnerMetric ? `${winnerMetric.mae} / ${winnerMetric.r2}` : '—'}
            </div>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Temporal Split</div>
            <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {forecast.trainingWindowHours}h / {forecast.validationWindowHours}h
            </div>
          </div>
        </div>
      )}

      {/* Forecast Band Chart */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {forecast ? formatClassificationLabel(forecast.dataClassification) : 'ML Forecast'} ·{' '}
              Trained {formatTimestampIST(forecast?.trainedAt ?? null)}
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">
              24-Hour PM2.5 Projection & 90% Prediction Interval
            </h2>
          </div>
        </div>

        {loading ? (
          <div className="h-64 flex items-center justify-center text-sm text-slate-500">
            Running temporal split validation and solving Ridge regression weights...
          </div>
        ) : forecast && forecast.status === 'ready' ? (
          <>
            <ForecastBandChart
              recentObserved={history?.points ?? []}
              forecast={forecast.points}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
              {forecast.caveat}
            </p>
          </>
        ) : (
          <div className="p-6 bg-slate-50 dark:bg-slate-800/50 rounded-lg text-sm text-slate-600 dark:text-slate-300">
            {forecast?.unavailableReason ?? forecast?.caveat ?? 'Insufficient hourly history for walk-forward training.'}
          </div>
        )}
      </section>

      {/* Candidate Benchmark + Feature Engineering & Horizon Table */}
      {forecast && forecast.status === 'ready' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Candidate Model Benchmark (Out-of-Sample Holdout)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 font-medium">Model</th>
                    <th className="py-2 font-medium text-right">MAE</th>
                    <th className="py-2 font-medium text-right">RMSE</th>
                    <th className="py-2 font-medium text-right">R²</th>
                    <th className="py-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono tabular-nums">
                  {forecast.modelsEvaluated.map((m) => (
                    <tr key={m.modelId} className="h-12">
                      <td className="font-sans pr-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {m.modelName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {m.description}
                        </div>
                      </td>
                      <td className="text-right pr-3">{m.mae}</td>
                      <td className="text-right font-semibold pr-3">{m.rmse}</td>
                      <td className="text-right pr-3">{m.r2}</td>
                      <td className="text-right">
                        {m.isSelected ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            Selected
                          </span>
                        ) : (
                          <span className="text-slate-400">Baseline / Alt</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Leakage-Safe Feature Vector (Strictly &le; t)
              </div>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                X(t) = [1, PM2.5(t), PM2.5(t-1), PM2.5(t-3), PM2.5(t-6), PM2.5(t-24), sin(2πh/24), cos(2πh/24), WindSpeed(t), RelativeHumidity(t)]
              </p>
            </div>
          </section>

          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Projected Horizons (+1h to +24h)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-sans">
                    <th className="py-2 font-medium">Horizon</th>
                    <th className="py-2 font-medium text-right">PM2.5</th>
                    <th className="py-2 font-medium text-right">90% PI</th>
                    <th className="py-2 font-medium text-right">Proj. AQI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {forecast.points
                    .filter((p) => [1, 2, 3, 6, 9, 12, 18, 24].includes(p.horizonHour))
                    .map((p) => {
                      const st = getCategoryStyles(p.projectedCategory);
                      return (
                        <tr key={p.horizonHour} className="h-9">
                          <td className="text-slate-700 dark:text-slate-300">
                            +{p.horizonHour}h ({formatTimestampIST(p.timestamp).replace(' IST', '')})
                          </td>
                          <td className="text-right font-semibold text-slate-900 dark:text-slate-100">
                            {p.predictedPm25}
                          </td>
                          <td className="text-right text-slate-500 dark:text-slate-400">
                            [{p.lower90Pm25}–{p.upper90Pm25}]
                          </td>
                          <td className={`text-right font-semibold ${st.text}`}>
                            {p.projectedAqi} ({p.projectedCategory})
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
