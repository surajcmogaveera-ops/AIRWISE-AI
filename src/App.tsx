import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BrainCircuit,
  Cpu,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { api, type StationSummaryRow } from './lib/apiClient.ts';
import { AssistantDrawer } from './components/AssistantDrawer.tsx';
import { IndoorIoTAssistantView } from './components/IndoorIoTAssistantView.tsx';
import { MachineLearningView } from './components/MachineLearningView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { RealTimeAnalyticsView } from './components/RealTimeAnalyticsView.tsx';
import type {
  IngestionRunStatus,
  MonitoringStation,
  StationAirQualityResponse,
  WeatherCurrentResponse,
  WeatherHistorySnapshot,
} from './shared/types.ts';

type ActiveSection = 'overview' | 'realtime' | 'ml' | 'iot_assistant';

const SIDEBAR_ITEMS: Array<{
  id: ActiveSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'realtime', label: 'Real-time analytics', icon: Activity },
  { id: 'ml', label: 'Machine learning models', icon: BrainCircuit },
  { id: 'iot_assistant', label: 'Indoor & IoT AI Assistant', icon: Cpu },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('overview');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);

  const [stations, setStations] = useState<MonitoringStation[]>([]);
  const [summaries, setSummaries] = useState<StationSummaryRow[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string>('blr-btm-layout');

  const [airQuality, setAirQuality] = useState<StationAirQualityResponse | null>(null);
  const [weather, setWeather] = useState<WeatherCurrentResponse | null>(null);
  const [weatherHistory, setWeatherHistory] = useState<WeatherHistorySnapshot[]>([]);
  const [ingestionStatuses, setIngestionStatuses] = useState<IngestionRunStatus[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const loadStationDetails = useCallback(async (stationId: string) => {
    setLoading(true);
    setError(null);
    try {
      const [aqRes, weatherRes, weatherHistRes, ingRes] = await Promise.all([
        api.getCurrentAirQuality(stationId),
        api.getCurrentWeather(stationId),
        api.getWeatherHistory(stationId),
        api.getIngestionStatus(),
      ]);
      setAirQuality(aqRes);
      setWeather(weatherRes);
      setWeatherHistory(weatherHistRes.snapshots);
      setIngestionStatuses(ingRes.statuses);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load station environmental telemetry',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadNetworkOverview = useCallback(async () => {
    try {
      const res = await api.getStationsSummary();
      setStations(res.stations);
      setSummaries(res.summaries);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Bengaluru station network');
    }
  }, []);

  useEffect(() => {
    loadNetworkOverview();
  }, [loadNetworkOverview]);

  useEffect(() => {
    if (selectedStationId) {
      loadStationDetails(selectedStationId);
    }
  }, [selectedStationId, loadStationDetails]);

  const handleRefresh = useCallback(() => {
    loadNetworkOverview();
    loadStationDetails(selectedStationId);
  }, [loadNetworkOverview, loadStationDetails, selectedStationId]);

  const activeStation =
    stations.find((s) => s.id === selectedStationId) ??
    airQuality?.station ?? {
      id: selectedStationId,
      name: 'BTM Layout',
      shortName: 'BTM Layout',
      city: 'Bengaluru',
      state: 'Karnataka',
      zoneType: 'Residential' as const,
      latitude: 12.9166,
      longitude: 77.6101,
      elevationM: 902,
      operator: 'CPCB',
    };

  const currentNavLabel =
    SIDEBAR_ITEMS.find((item) => item.id === activeSection)?.label ?? 'Overview';

  const renderSidebarContent = () => (
    <div className="h-full flex flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="px-2 pt-1 pb-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveSection('overview');
              setMobileSidebarOpen(false);
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap"
          >
            AIRWISE AI
          </a>
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Primary vertical navigation" className="space-y-1.5">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div>
          <label
            htmlFor="sidebar-station-select"
            className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5 px-1"
          >
            Active Station
          </label>
          <select
            id="sidebar-station-select"
            value={selectedStationId}
            onChange={(e) => setSelectedStationId(e.target.value)}
            className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {stations.map((st) => (
              <option key={st.id} value={st.id}>
                {st.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setIsDark((d) => !d)}
          className="w-full h-9 px-3 text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 transition-colors flex items-center justify-between"
        >
          <span>{isDark ? 'Light Appearance' : 'Dark Appearance'}</span>
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#07090E] text-[#0F172A] dark:text-[#F1F5F9]">
      {/* Desktop Vertical Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen bg-white dark:bg-[#0B0F17] border-r border-slate-200 dark:border-slate-800">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Vertical Sidebar Overlay */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#0B0F17] border-r border-slate-200 dark:border-slate-800 z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Header Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-[#0B0F17]/95 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open vertical navigation menu"
              className="lg:hidden w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
                Bengaluru
              </span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs font-mono text-slate-500 dark:text-slate-400">
              {activeStation.shortName}
            </span>
            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:opacity-90 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Ask Assistant
            </button>
          </div>
        </header>

        <main className="flex-1">
          {activeSection === 'overview' && (
            <OverviewView
              stations={stations}
              summaries={summaries}
              selectedStationId={selectedStationId}
              onSelectStation={setSelectedStationId}
              airQuality={airQuality}
              weather={weather}
              weatherHistory={weatherHistory}
              ingestionStatuses={ingestionStatuses}
              loading={loading}
              error={error}
              onRefresh={handleRefresh}
            />
          )}

          {activeSection === 'realtime' && (
            <RealTimeAnalyticsView
              stations={stations}
              summaries={summaries}
              selectedStationId={selectedStationId}
              onSelectStation={setSelectedStationId}
            />
          )}

          {activeSection === 'ml' && (
            <MachineLearningView
              stations={stations}
              selectedStationId={selectedStationId}
              onSelectStation={setSelectedStationId}
            />
          )}

          {activeSection === 'iot_assistant' && (
            <IndoorIoTAssistantView
              stations={stations}
              summaries={summaries}
              selectedStationId={selectedStationId}
              onSelectStation={setSelectedStationId}
            />
          )}
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 py-5 px-4 sm:px-6 lg:px-8 text-xs text-slate-500 dark:text-slate-400">
          <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <span>AIRWISE AI · Bengaluru Environmental Intelligence Platform</span>
            <span>
              Air Quality & Model Weather by Open-Meteo / Copernicus CAMS (CC BY 4.0) · India CPCB NAQI Methodology
            </span>
          </div>
        </footer>
      </div>

      <AssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        activeStationId={selectedStationId}
        activeStationName={activeStation.name}
      />
    </div>
  );
}
