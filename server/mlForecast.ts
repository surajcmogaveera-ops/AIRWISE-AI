import { categorizeAqi, computeSingleSubIndex } from '../src/shared/cpcbAqi.ts';
import type {
  ForecastPoint,
  ForecastResponse,
  HourlyAirQualityPoint,
  ModelEvaluationMetric,
  MonitoringStation,
} from '../src/shared/types.ts';
import { getStationHourlyAirQuality, getStationHourlyWeatherHistory } from './providers.ts';

interface FeatureSample {
  timestamp: string;
  hourOfDay: number;
  features: number[]; // [1, pm25_t, pm25_t1, pm25_t3, pm25_t6, pm25_t24, sinH, cosH, wind, humidity]
  targetNextPm25: number;
  targetNextPm10: number;
}

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) {
        pivotRow = r;
      }
    }
    if (Math.abs(M[pivotRow][col]) < 1e-10) {
      return null;
    }
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];

    const div = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= div;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }
  return M.map((row) => row[n]);
}

function fitRidgeRegression(X: number[][], y: number[], lambda = 4.0): number[] {
  const p = X[0].length;
  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);

  for (let i = 0; i < X.length; i++) {
    const row = X[i];
    const target = y[i];
    for (let j = 0; j < p; j++) {
      Xty[j] += row[j] * target;
      for (let k = 0; k < p; k++) {
        XtX[j][k] += row[j] * row[k];
      }
    }
  }
  // Regularize all non-intercept coefficients
  for (let j = 1; j < p; j++) {
    XtX[j][j] += lambda;
  }

  return solveLinearSystem(XtX, Xty) ?? [y.reduce((a, b) => a + b, 0) / y.length, ...Array(p - 1).fill(0)];
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function evaluatePredictions(actual: number[], predicted: number[]): {
  mae: number;
  rmse: number;
  r2: number;
} {
  const n = actual.length;
  if (n === 0) return { mae: 0, rmse: 0, r2: 0 };
  const meanActual = actual.reduce((a, b) => a + b, 0) / n;
  let absSum = 0;
  let sqSum = 0;
  let ssTot = 0;

  for (let i = 0; i < n; i++) {
    const err = actual[i] - predicted[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    ssTot += (actual[i] - meanActual) ** 2;
  }

  const mae = Number((absSum / n).toFixed(2));
  const rmse = Number(Math.sqrt(sqSum / n).toFixed(2));
  const r2 = ssTot > 1e-6 ? Number((1 - sqSum / ssTot).toFixed(3)) : 0;
  return { mae, rmse, r2 };
}

export async function runStationForecast(station: MonitoringStation): Promise<ForecastResponse> {
  const [aqRes, weatherHourly] = await Promise.all([
    getStationHourlyAirQuality(station),
    getStationHourlyWeatherHistory(station),
  ]);

  const hourly: HourlyAirQualityPoint[] = [...aqRes.hourly].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );

  const weatherMap = new Map(
    weatherHourly.map((w) => [w.timestamp.slice(0, 13), w]),
  );

  // Build leakage-safe supervised samples (each sample uses strictly <= t inputs to predict t+1)
  const samples: FeatureSample[] = [];
  for (let i = 24; i < hourly.length - 1; i++) {
    const curr = hourly[i];
    const next = hourly[i + 1];
    const lag1 = hourly[i - 1];
    const lag3 = hourly[i - 3];
    const lag6 = hourly[i - 6];
    const lag24 = hourly[i - 24];

    if (
      curr.pm25 === null ||
      next.pm25 === null ||
      lag1.pm25 === null ||
      lag3.pm25 === null ||
      lag6.pm25 === null ||
      lag24.pm25 === null
    ) {
      continue;
    }

    const hourOfDay = new Date(curr.timestamp).getHours();
    const angle = (2 * Math.PI * hourOfDay) / 24;
    const w = weatherMap.get(curr.timestamp.slice(0, 13));
    const wind = w?.windSpeedKmh ?? 8.0;
    const humidity = (w?.humidityPct ?? 60.0) / 100.0;

    samples.push({
      timestamp: curr.timestamp,
      hourOfDay,
      features: [
        1,
        curr.pm25,
        lag1.pm25,
        lag3.pm25,
        lag6.pm25,
        lag24.pm25,
        Math.sin(angle),
        Math.cos(angle),
        wind,
        humidity,
      ],
      targetNextPm25: next.pm25,
      targetNextPm10: next.pm10 ?? next.pm25 * 1.75,
    });
  }

  if (samples.length < 48) {
    return {
      status: 'insufficient_history',
      station,
      dataClassification: 'ml_forecast',
      trainedAt: new Date().toISOString(),
      trainingWindowHours: samples.length,
      validationWindowHours: 0,
      selectedModel: null,
      modelsEvaluated: [],
      points: [],
      caveat: 'Forecasts withheld: minimum 48 contiguous hourly lag samples are required for leakage-safe temporal validation.',
      unavailableReason: `Only ${samples.length} valid contiguous hourly samples available from provider.`,
    };
  }

  // Strict temporal split: train on older window, evaluate on most recent 36 hours (no shuffling!)
  const valSize = Math.min(36, Math.max(18, Math.floor(samples.length * 0.25)));
  const trainSamples = samples.slice(0, samples.length - valSize);
  const valSamples = samples.slice(samples.length - valSize);

  const XTrain = trainSamples.map((s) => s.features);
  const yTrain = trainSamples.map((s) => s.targetNextPm25);
  const yValActual = valSamples.map((s) => s.targetNextPm25);

  // Model 1: Persistence Baseline (y_hat(t+1) = y(t))
  const predPersistence = valSamples.map((s) => s.features[1]);
  const metricsPersistence = evaluatePredictions(yValActual, predPersistence);

  // Model 2: Ridge Multi-Variate Linear Regression (lagged PM2.5 + cyclical hour + wind/humidity)
  const ridgeWeights = fitRidgeRegression(XTrain, yTrain, 8.0);
  const predRidge = valSamples.map((s) => Math.max(2, dot(ridgeWeights, s.features)));
  const metricsRidge = evaluatePredictions(yValActual, predRidge);

  // Model 3: Diurnal-ARX Hybrid (learns hourly seasonal baseline + Ridge residual blend)
  const hourlyMeans = Array(24).fill(0);
  const hourlyCounts = Array(24).fill(0);
  for (const s of trainSamples) {
    hourlyMeans[s.hourOfDay] += s.targetNextPm25;
    hourlyCounts[s.hourOfDay] += 1;
  }
  const globalMean = yTrain.reduce((a, b) => a + b, 0) / yTrain.length;
  for (let h = 0; h < 24; h++) {
    hourlyMeans[h] = hourlyCounts[h] > 0 ? hourlyMeans[h] / hourlyCounts[h] : globalMean;
  }
  const predHybrid = valSamples.map((s, idx) => {
    const nextHour = (s.hourOfDay + 1) % 24;
    const diurnalPrior = hourlyMeans[nextHour];
    return Math.max(2, 0.72 * predRidge[idx] + 0.28 * diurnalPrior);
  });
  const metricsHybrid = evaluatePredictions(yValActual, predHybrid);

  const candidates: Array<{
    id: string;
    name: string;
    description: string;
    metrics: { mae: number; rmse: number; r2: number };
    residuals: number[];
  }> = [
    {
      id: 'persistence_baseline',
      name: 'Persistence Baseline',
      description: 'Assumes next-hour concentration equals current reading (y[t+1] = y[t]).',
      metrics: metricsPersistence,
      residuals: yValActual.map((y, i) => Math.abs(y - predPersistence[i])),
    },
    {
      id: 'ridge_arx',
      name: 'Ridge Autoregressive (ARX)',
      description: 'L2-regularized regression over lags (t, t-1, t-3, t-6, t-24), diurnal sin/cos, wind speed & humidity.',
      metrics: metricsRidge,
      residuals: yValActual.map((y, i) => Math.abs(y - predRidge[i])),
    },
    {
      id: 'diurnal_arx_ensemble',
      name: 'Diurnal-ARX Hybrid Ensemble',
      description: 'Blends Ridge ARX dynamics (72%) with empirical station diurnal cycle prior (28%).',
      metrics: metricsHybrid,
      residuals: yValActual.map((y, i) => Math.abs(y - predHybrid[i])),
    },
  ];

  // Select model with lowest validation RMSE
  candidates.sort((a, b) => a.metrics.rmse - b.metrics.rmse);
  const winner = candidates[0];

  const modelsEvaluated: ModelEvaluationMetric[] = candidates.map((c, idx) => ({
    modelId: c.id,
    modelName: c.name,
    description: c.description,
    mae: c.metrics.mae,
    rmse: c.metrics.rmse,
    r2: c.metrics.r2,
    validationHours: valSamples.length,
    isSelected: idx === 0,
  }));

  // 90th percentile absolute residual for empirical prediction interval scaling
  const sortedRes = [...winner.residuals].sort((a, b) => a - b);
  const q90Base = sortedRes[Math.min(sortedRes.length - 1, Math.floor(sortedRes.length * 0.9))] || 4.0;

  // Estimate empirical PM10/PM2.5 ratio from recent 24h observations
  const recentValid = hourly.slice(-24).filter((p) => p.pm25 !== null && p.pm10 !== null && p.pm25 > 0);
  const pmRatio =
    recentValid.length > 0
      ? recentValid.reduce((acc, p) => acc + (p.pm10! / p.pm25!), 0) / recentValid.length
      : 1.75;

  // Recursive 24-hour forecast using real forecasted weather covariates where available
  const pm25Buffer = hourly
    .filter((p) => p.pm25 !== null)
    .map((p) => p.pm25 as number);
  const lastPoint = hourly[hourly.length - 1];
  const baseTimeMs = new Date(lastPoint.timestamp).getTime();

  const points: ForecastPoint[] = [];
  for (let h = 1; h <= 24; h++) {
    const targetMs = baseTimeMs + h * 3600 * 1000;
    const targetDate = new Date(targetMs);
    const prevHour = new Date(targetMs - 3600 * 1000).getHours();
    const angle = (2 * Math.PI * prevHour) / 24;
    const targetKey = targetDate.toISOString().slice(0, 13);
    const w = weatherMap.get(targetKey);
    const wind = w?.windSpeedKmh ?? 8.0;
    const humidity = (w?.humidityPct ?? 60.0) / 100.0;

    const len = pm25Buffer.length;
    const x = [
      1,
      pm25Buffer[len - 1],
      pm25Buffer[len - 2],
      pm25Buffer[len - 4],
      pm25Buffer[len - 7],
      pm25Buffer[Math.max(0, len - 25)],
      Math.sin(angle),
      Math.cos(angle),
      wind,
      humidity,
    ];

    let predPm25: number;
    if (winner.id === 'persistence_baseline') {
      predPm25 = pm25Buffer[len - 1];
    } else if (winner.id === 'ridge_arx') {
      predPm25 = Math.max(3, dot(ridgeWeights, x));
    } else {
      const rPred = Math.max(3, dot(ridgeWeights, x));
      const dPrior = hourlyMeans[targetDate.getHours()];
      predPm25 = Math.max(3, 0.72 * rPred + 0.28 * dPrior);
    }

    // Horizon uncertainty grows proportional to sqrt(horizon)
    const halfWidth = q90Base * Math.sqrt(1 + (h - 1) * 0.22);
    const lower90 = Number(Math.max(1, predPm25 - halfWidth).toFixed(1));
    const upper90 = Number((predPm25 + halfWidth).toFixed(1));
    const predPm25Rounded = Number(predPm25.toFixed(1));
    const predPm10Rounded = Number((predPm25 * pmRatio).toFixed(1));

    const sub25 = computeSingleSubIndex('PM2.5', predPm25Rounded) ?? 0;
    const sub10 = computeSingleSubIndex('PM10', predPm10Rounded) ?? 0;
    const projectedAqi = Math.max(sub25, sub10);

    pm25Buffer.push(predPm25);

    points.push({
      timestamp: targetDate.toISOString(),
      horizonHour: h,
      predictedPm25: predPm25Rounded,
      lower90Pm25: lower90,
      upper90Pm25: upper90,
      predictedPm10: predPm10Rounded,
      projectedAqi,
      projectedCategory: categorizeAqi(projectedAqi),
    });
  }

  return {
    status: 'ready',
    station,
    dataClassification: 'ml_forecast',
    trainedAt: new Date().toISOString(),
    trainingWindowHours: trainSamples.length,
    validationWindowHours: valSamples.length,
    selectedModel: winner.name,
    modelsEvaluated,
    points,
    caveat:
      'ML forecasts are model-projected trajectories trained via walk-forward temporal split on recent 7-day station history; they are NOT observed measurements.',
  };
}
