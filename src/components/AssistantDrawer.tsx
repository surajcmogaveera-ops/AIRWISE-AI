import { useState } from 'react';
import { Send, X, ChevronDown, ChevronRight } from 'lucide-react';
import { api } from '../lib/apiClient.ts';
import type { AssistantToolTrace } from '../shared/types.ts';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  toolTraces?: AssistantToolTrace[];
  model?: string;
}

interface AssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  activeStationId: string;
  activeStationName: string;
}

const SUGGESTED_PROMPTS = [
  'What is the current AQI and dominant pollutant for this station?',
  'How do current weather conditions affect dispersion today?',
  'What does the 24-hour ML forecast project and what is its validation RMSE?',
  'Compare pollution exposure from Koramangala to Whitefield.',
  'Are any indoor ESP32 sensors currently connected?',
];

export function AssistantDrawer({
  open,
  onClose,
  activeStationId,
  activeStationName,
}: AssistantDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedTraceIdx, setExpandedTraceIdx] = useState<number | null>(null);

  if (!open) return null;

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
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
        activeStationId,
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
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50">
      <aside
        aria-label="Grounded Environmental AI Assistant"
        className="w-full max-w-lg h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex flex-col"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Grounded Environmental Assistant
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Active station: {activeStationName} · Tool-verified data only
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assistant"
            className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 inline-flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Ask any question about current Bengaluru AQI, pollutant sub-indices, Open-Meteo weather dispersion, ML forecasts, corridor routes, or indoor ESP32 telemetry. Every claim is retrieved via verified backend tools.
              </p>
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Suggested Grounded Queries
                </div>
                {SUGGESTED_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendMessage(q)}
                    className="w-full text-left px-3.5 py-2.5 text-xs bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 transition-colors"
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
                className={`inline-block max-w-[92%] px-4 py-3 rounded-xl text-sm leading-relaxed whitespace-pre-wrap text-left ${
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
              Querying verified environmental tools and synthesizing answer...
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
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about current AQI, forecasts, or routes..."
            className="flex-1 h-10 px-3.5 text-sm bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600"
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
      </aside>
    </div>
  );
}
