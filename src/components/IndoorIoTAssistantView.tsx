import { useState } from 'react';
import { Send, ChevronDown, ChevronRight, Box } from 'lucide-react';
import { api, type StationSummaryRow } from '../lib/apiClient.ts';
import type { AssistantToolTrace, MonitoringStation } from '../shared/types.ts';
import { Atmospheric3DView } from './Atmospheric3DView.tsx';
import { IndoorIoTView } from './IndoorIoTView.tsx';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  toolTraces?: AssistantToolTrace[];
  model?: string;
}

interface IndoorIoTAssistantViewProps {
  stations: MonitoringStation[];
  summaries: StationSummaryRow[];
  selectedStationId: string;
  onSelectStation: (id: string) => void;
}

const QUICK_PROMPTS = [
  'What is the current AQI and dominant pollutant at the selected station?',
  'Are any indoor ESP32 sensors connected and how do they compare to outdoor levels?',
  'What does the 24-hour ML forecast project and what is its validation RMSE?',
  'Compare pollution exposure between Koramangala and Whitefield.',
];

export function IndoorIoTAssistantView({
  stations,
  summaries,
  selectedStationId,
  onSelectStation,
}: IndoorIoTAssistantViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedTraceIdx, setExpandedTraceIdx] = useState<number | null>(null);
  const [showHardware3D, setShowHardware3D] = useState(false);

  const activeStation = stations.find((s) => s.id === selectedStationId) ?? stations[0];

  const sendMessage = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const historyPayload = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await api.chatAssistant({
        message: trimmed,
        history: historyPayload,
        activeStationId: selectedStationId,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: res.reply,
          toolTraces: res.toolTraces,
          model: res.model,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8 pb-8">
      {/* Grounded Environmental AI Assistant Section */}
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Indoor, IoT & Grounded AI Assistant
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Tool-grounded environmental intelligence paired with ESP32 indoor sensor ingestion & 3D hardware inspection
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowHardware3D((v) => !v)}
            className="h-10 px-4 text-xs font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
          >
            <Box className="w-4 h-4" />
            {showHardware3D ? 'Hide 3D ESP32 Hardware Pod' : 'Inspect 3D ESP32 Hardware Pod'}
          </button>
        </div>

        {showHardware3D && (
          <div className="space-y-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Interactive 10-part ESP32 + PMS5003 + BME280 + SCD40 Hardware Assembly (drag to orbit, slide Exploded View in bottom dock)
            </div>
            <Atmospheric3DView
              stations={stations}
              summaries={summaries}
              selectedStationId={selectedStationId}
              onSelectStation={onSelectStation}
              initialMode="hardware"
              embedded
            />
          </div>
        )}

        {/* Embedded Grounded AI Assistant Workspace */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Grounded Environmental AI Assistant
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Station context: {activeStation?.name ?? selectedStationId} · All measurements verified via live backend tool calls
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              gemini-4-hydrogen · Tool-Grounded
            </span>
          </div>

          <div className="p-6 space-y-4 max-h-[420px] overflow-y-auto">
            {messages.length === 0 && (
              <div className="space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Ask about current outdoor AQI, indoor ESP32 readings, ML forecast accuracy, or corridor exposure. Every answer queries verified server data first.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="text-left px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`space-y-2 ${m.role === 'user' ? 'text-right' : 'text-left'}`}
              >
                <div
                  className={`inline-block max-w-[90%] px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap text-left ${
                    m.role === 'user'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>

                {m.toolTraces && m.toolTraces.length > 0 && (
                  <div className="text-left">
                    <button
                      type="button"
                      onClick={() => setExpandedTraceIdx(expandedTraceIdx === idx ? null : idx)}
                      className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-700 dark:text-cyan-400 hover:underline"
                    >
                      {expandedTraceIdx === idx ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      Verified via {m.toolTraces.length} backend tool call(s)
                    </button>

                    {expandedTraceIdx === idx && (
                      <div className="mt-2 p-3 bg-slate-100 dark:bg-slate-800 rounded-lg space-y-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        {m.toolTraces.map((t, ti) => (
                          <div key={ti} className="border-b last:border-b-0 border-slate-200 dark:border-slate-700 pb-1.5 last:pb-0">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {t.toolName} · {t.dataClassification}
                            </div>
                            <div>{t.summary}</div>
                            {t.timestamp && <div className="text-slate-400">Timestamp: {t.timestamp}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Querying verified environmental tools and generating grounded response...
              </div>
            )}

            {error && (
              <div role="alert" className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-slate-50/70 dark:bg-slate-900"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about indoor sensors, outdoor AQI, ML forecasts, or corridor routes..."
              className="flex-1 h-10 px-3.5 text-sm bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="h-10 px-4 bg-cyan-600 hover:bg-cyan-700 text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </section>
      </div>

      {/* Indoor IoT Hardware Registration & Authenticated Telemetry */}
      <IndoorIoTView stations={stations} summaries={summaries} />
    </div>
  );
}
