import type { AqiCategory, DataClassification } from '../shared/types.ts';

export function getCategoryStyles(category: AqiCategory): {
  text: string;
  bgSoft: string;
  border: string;
  hex: string;
  threeHex: number;
} {
  switch (category) {
    case 'Good':
      return {
        text: 'text-emerald-700 dark:text-emerald-400',
        bgSoft: 'bg-emerald-50 dark:bg-emerald-950/50',
        border: 'border-emerald-200 dark:border-emerald-800',
        hex: '#16A34A',
        threeHex: 0x16a34a,
      };
    case 'Satisfactory':
      return {
        text: 'text-lime-700 dark:text-lime-400',
        bgSoft: 'bg-lime-50 dark:bg-lime-950/50',
        border: 'border-lime-200 dark:border-lime-800',
        hex: '#65A30D',
        threeHex: 0x84cc16,
      };
    case 'Moderate':
      return {
        text: 'text-amber-700 dark:text-amber-400',
        bgSoft: 'bg-amber-50 dark:bg-amber-950/50',
        border: 'border-amber-200 dark:border-amber-800',
        hex: '#D97706',
        threeHex: 0xf59e0b,
      };
    case 'Poor':
      return {
        text: 'text-orange-700 dark:text-orange-400',
        bgSoft: 'bg-orange-50 dark:bg-orange-950/50',
        border: 'border-orange-200 dark:border-orange-800',
        hex: '#EA580C',
        threeHex: 0xf97316,
      };
    case 'Very Poor':
      return {
        text: 'text-rose-700 dark:text-rose-400',
        bgSoft: 'bg-rose-50 dark:bg-rose-950/50',
        border: 'border-rose-200 dark:border-rose-800',
        hex: '#DC2626',
        threeHex: 0xef4444,
      };
    case 'Severe':
      return {
        text: 'text-red-800 dark:text-red-300',
        bgSoft: 'bg-red-100 dark:bg-red-950/60',
        border: 'border-red-300 dark:border-red-800',
        hex: '#991B1B',
        threeHex: 0xb91c1c,
      };
    default:
      return {
        text: 'text-slate-600 dark:text-slate-400',
        bgSoft: 'bg-slate-100 dark:bg-slate-800/50',
        border: 'border-slate-200 dark:border-slate-700',
        hex: '#64748B',
        threeHex: 0x64748b,
      };
  }
}

export function formatCompassDirection(deg: number | null): string {
  if (deg === null || Number.isNaN(deg)) return 'N/A';
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return `${dirs[idx]} (${Math.round(deg)}°)`;
}

export function formatTimestampIST(iso: string | null): string {
  if (!iso) return 'Unavailable';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }) + ' IST';
}

export function formatClassificationLabel(cls: DataClassification): string {
  switch (cls) {
    case 'observed_ground_station':
      return 'Observed Ground Station';
    case 'copernicus_cams_reanalysis':
      return 'Copernicus CAMS Hourly Analysis';
    case 'model_current_weather':
      return 'Model-Based Current Weather';
    case 'ml_forecast':
      return 'ML Walk-Forward Forecast';
    case 'idw_interpolated_estimate':
      return 'IDW Spatial Estimate';
    case 'uncalibrated_iot_sensor':
      return 'ESP32 IoT Sensor Reading';
  }
}
