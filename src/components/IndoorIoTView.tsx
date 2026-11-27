import { useEffect, useState } from 'react';
import { Cpu, Plus, Send, Copy, Check } from 'lucide-react';
import { api, type StationSummaryRow } from '../lib/apiClient.ts';
import { formatTimestampIST } from '../lib/aqiStyling.ts';
import type { IoTDevice, IoTSensorReading, MonitoringStation } from '../shared/types.ts';

interface IndoorIoTViewProps {
  stations: MonitoringStation[];
  summaries: StationSummaryRow[];
}

export function IndoorIoTView({ stations, summaries }: IndoorIoTViewProps) {
  const [devices, setDevices] = useState<IoTDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [readings, setReadings] = useState<IoTSensorReading[]>([]);

  // Registration form
  const [name, setName] = useState('');
  const [roomLabel, setRoomLabel] = useState('');
  const [nearestStationId, setNearestStationId] = useState(stations[0]?.id ?? 'blr-btm-layout');
  const [calOffset, setCalOffset] = useState(0);
  const [issuedToken, setIssuedToken] = useState<{ deviceId: string; token: string } | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Authenticated telemetry packet test form
  const [tokenInput, setTokenInput] = useState('');
  const [pm25Input, setPm25Input] = useState('18.5');
  const [pm10Input, setPm10Input] = useState('32.0');
  const [tempInput, setTempInput] = useState('24.5');
  const [humidityInput, setHumidityInput] = useState('54');
  const [co2Input, setCo2Input] = useState('680');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDevices = async () => {
    try {
      const res = await api.listIoTDevices();
      setDevices(res.devices);
      if (res.devices.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(res.devices[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load IoT registry');
    }
  };

  useEffect(() => {
    loadDevices();
  }, []);

  useEffect(() => {
    if (!selectedDeviceId) {
      setReadings([]);
      return;
    }
    api
      .getIoTReadings(selectedDeviceId)
      .then((res) => setReadings(res.readings))
      .catch(() => {});
  }, [selectedDeviceId]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    try {
      const res = await api.registerIoTDevice({
        name,
        roomLabel,
        nearestStationId,
        calibrationOffsetPm25: calOffset,
      });
      setIssuedToken({ deviceId: res.device.id, token: res.rawToken });
      setTokenInput(res.rawToken);
      setSelectedDeviceId(res.device.id);
      setName('');
      setRoomLabel('');
      await loadDevices();
      setStatusMsg(`Registered ESP32 node ${res.device.id}. Save the bearer token below — it is hashed on the server.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Device registration failed');
    }
  };

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeviceId) return;
    setError(null);
    setStatusMsg(null);
    try {
      await api.ingestIoTReading(tokenInput.trim(), {
        deviceId: selectedDeviceId,
        pm25: Number(pm25Input),
        pm10: Number(pm10Input),
        temperatureC: Number(tempInput),
        humidityPct: Number(humidityInput),
        co2Ppm: Number(co2Input),
      });
      await loadDevices();
      const rdRes = await api.getIoTReadings(selectedDeviceId);
      setReadings(rdRes.readings);
      setStatusMsg('Authenticated ESP32 sensor reading validated and persisted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Telemetry ingestion failed');
    }
  };

  const activeDevice = devices.find((d) => d.id === selectedDeviceId) ?? null;
  const outdoorRef = activeDevice
    ? summaries.find((s) => s.station.id === activeDevice.nearestStationId) ?? null
    : null;

  const indoorPm25 = activeDevice?.latestReading?.pm25 ?? null;
  const outdoorPm25 = outdoorRef?.pm25 ?? null;
  const ioDelta =
    indoorPm25 !== null && outdoorPm25 !== null
      ? Number((indoorPm25 - outdoorPm25).toFixed(1))
      : null;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Indoor Air Quality & ESP32 IoT Sensor Integration
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Hardware pipeline: ESP32 (PMS5003 + BME280 + SCD40) → SHA-256 Token Auth → Validation → Indoor vs. Outdoor Comparison. Uncalibrated sensors are never conflated with CPCB stations.
        </p>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-sm text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {statusMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-lg text-sm text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {issuedToken && (
        <div className="p-5 bg-slate-900 text-slate-100 rounded-xl border border-slate-700 space-y-2">
          <div className="text-xs font-mono text-cyan-400">
            One-Time Device Ingestion Token Issued for {issuedToken.deviceId}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 px-3.5 py-2.5 rounded-lg font-mono text-xs break-all">
            <span>{issuedToken.token}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(issuedToken.token);
                setCopiedToken(true);
                setTimeout(() => setCopiedToken(false), 1800);
              }}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 inline-flex items-center gap-1 shrink-0"
            >
              {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedToken ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Register ESP32 Node */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Register ESP32 Sensor Node
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Provisions a SHA-256 authenticated device ID and calibration profile.
            </p>
          </div>

          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Device Name
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Lab Node Alpha"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Indoor Zone / Room
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Study / Living Room"
                value={roomLabel}
                onChange={(e) => setRoomLabel(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Outdoor Reference Station
                </label>
                <select
                  value={nearestStationId}
                  onChange={(e) => setNearestStationId(e.target.value)}
                  className="w-full h-10 px-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  {stations.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.shortName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  PM2.5 Offset (µg/m³)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={calOffset}
                  onChange={(e) => setCalOffset(Number(e.target.value))}
                  className="w-full h-10 px-3 text-sm font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full h-10 px-4 text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:opacity-90 transition-opacity inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Register Hardware Node
            </button>
          </form>
        </section>

        {/* Right: Active Indoor vs Outdoor Intelligence */}
        <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Indoor Telemetry & Outdoor Comparison
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real readings appear only after an authenticated ESP32 packet is ingested.
              </p>
            </div>

            {devices.length > 0 && (
              <select
                aria-label="Select registered IoT device"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                className="h-9 px-3 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg"
              >
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.roomLabel})
                  </option>
                ))}
              </select>
            )}
          </div>

          {!activeDevice ? (
            <div className="py-12 text-center space-y-2">
              <Cpu className="w-8 h-8 mx-auto text-slate-400" />
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                No indoor ESP32 sensors connected yet
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                AIRWISE AI does not fabricate indoor air quality measurements. Register an ESP32 node on the left and post an authenticated hardware packet to begin indoor-vs-outdoor analytics.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                <span>
                  ID: {activeDevice.id} · {activeDevice.hardwareProfile}
                </span>
                <span>
                  Status: <strong className="text-slate-900 dark:text-slate-100">{activeDevice.status}</strong> ·{' '}
                  {activeDevice.lastReadingAt ? formatTimestampIST(activeDevice.lastReadingAt) : 'Awaiting first packet'}
                </span>
              </div>

              {activeDevice.latestReading ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Indoor PM2.5</div>
                    <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {activeDevice.latestReading.pm25} µg/m³
                    </div>
                  </div>
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Outdoor ({outdoorRef?.station.shortName})
                    </div>
                    <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {outdoorPm25 !== null ? `${outdoorPm25} µg/m³` : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                    <div className="text-xs text-slate-500 dark:text-slate-400">Indoor–Outdoor Δ</div>
                    <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-cyan-700 dark:text-cyan-400">
                      {ioDelta !== null ? `${ioDelta > 0 ? '+' : ''}${ioDelta} µg/m³` : '—'}
                    </div>
                  </div>
                  <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-lg">
                    <div className="text-xs text-slate-500 dark:text-slate-400">CO₂ (SCD40)</div>
                    <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                      {activeDevice.latestReading.co2Ppm !== null
                        ? `${activeDevice.latestReading.co2Ppm} ppm`
                        : '—'}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-lg text-xs text-slate-600 dark:text-slate-300">
                  Device registered and awaiting its first authenticated POST to <code className="font-mono">/api/v1/iot/ingest</code>.
                </div>
              )}

              {/* Authenticated Packet Ingestion Tester */}
              <form onSubmit={handleIngest} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Send Authenticated Sensor Packet (POST /api/v1/iot/ingest)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                  <input
                    type="password"
                    required
                    placeholder="x-device-token"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    className="col-span-2 sm:col-span-2 h-9 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <input
                    type="number"
                    step="0.1"
                    required
                    placeholder="PM2.5"
                    value={pm25Input}
                    onChange={(e) => setPm25Input(e.target.value)}
                    aria-label="PM2.5 reading"
                    className="h-9 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <input
                    type="number"
                    step="0.1"
                    placeholder="PM10"
                    value={pm10Input}
                    onChange={(e) => setPm10Input(e.target.value)}
                    aria-label="PM10 reading"
                    className="h-9 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <input
                    type="number"
                    step="1"
                    placeholder="CO2 ppm"
                    value={co2Input}
                    onChange={(e) => setCo2Input(e.target.value)}
                    aria-label="CO2 reading"
                    className="h-9 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <button
                    type="submit"
                    className="h-9 px-3 text-xs font-medium bg-cyan-600 hover:bg-cyan-700 text-white rounded-md inline-flex items-center justify-center gap-1"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Ingest
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2.5 max-w-xs">
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Temp C"
                    value={tempInput}
                    onChange={(e) => setTempInput(e.target.value)}
                    aria-label="Temperature C"
                    className="h-8 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Humidity %"
                    value={humidityInput}
                    onChange={(e) => setHumidityInput(e.target.value)}
                    aria-label="Humidity percent"
                    className="h-8 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md"
                  />
                </div>
              </form>

              {readings.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 font-sans">
                        <th className="py-1.5 font-medium">Timestamp</th>
                        <th className="py-1.5 font-medium text-right">PM2.5</th>
                        <th className="py-1.5 font-medium text-right">PM10</th>
                        <th className="py-1.5 font-medium text-right">CO₂</th>
                        <th className="py-1.5 font-medium text-right">Mode</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {[...readings].reverse().slice(0, 6).map((r) => (
                        <tr key={r.id} className="h-8">
                          <td className="text-slate-600 dark:text-slate-400">
                            {formatTimestampIST(r.timestamp)}
                          </td>
                          <td className="text-right font-semibold">{r.pm25} µg/m³</td>
                          <td className="text-right">{r.pm10 ?? '—'}</td>
                          <td className="text-right">{r.co2Ppm ?? '—'} ppm</td>
                          <td className="text-right text-slate-500">{r.calibrationMode}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
