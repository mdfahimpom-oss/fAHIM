import { useState } from 'react';
import { CheckCircle2, Loader2, ShieldCheck, Trash2, XCircle } from 'lucide-react';
import { testProvider } from '../lib/api';
import type { AIProviderId, ServerStatus } from '../types/studio';

interface SettingsViewProps {
  status: ServerStatus | null;
  provider: AIProviderId;
  model: string;
  onChangeProviderModel: (provider: AIProviderId, model: string) => void;
  onRefreshStatus: () => void;
}

interface TestResult {
  ok: boolean;
  provider: AIProviderId;
  model: string;
  latencyMs: number;
  message: string;
}

export function SettingsView({
  status,
  provider,
  model,
  onChangeProviderModel,
  onRefreshStatus,
}: SettingsViewProps) {
  const [testing, setTesting] = useState<AIProviderId | null>(null);
  const [testResults, setTestResults] = useState<Partial<Record<AIProviderId, TestResult>>>({});
  const [clearedMsg, setClearedMsg] = useState('');

  const handleTest = async (target: AIProviderId) => {
    setTesting(target);
    try {
      const res = await testProvider(target);
      setTestResults((prev) => ({ ...prev, [target]: res }));
    } catch (err) {
      setTestResults((prev) => ({
        ...prev,
        [target]: {
          ok: false,
          provider: target,
          model: '',
          latencyMs: 0,
          message: err instanceof Error ? err.message : 'Test failed.',
        },
      }));
    } finally {
      setTesting(null);
    }
  };

  const handleClearHistory = () => {
    localStorage.removeItem('vip_fahim_threads_v1');
    setClearedMsg('Local chat history cleared.');
    setTimeout(() => setClearedMsg(''), 2500);
  };

  const models = status?.models ?? [];

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Engine &amp; Provider Settings</h1>
          <p className="text-sm text-slate-400 mt-1">
            Switch between Google Gemini and OpenAI providers, verify live server connections, and review active media processing engines.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshStatus}
          className="px-3.5 py-2 rounded-xl text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] cursor-pointer"
        >
          Refresh Status
        </button>
      </div>

      {/* Secure Server-Side Keys Notice */}
      <div className="rounded-2xl p-5 bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 flex gap-3.5">
        <ShieldCheck className="w-5 h-5 text-[#A855F7] shrink-0 mt-0.5" />
        <div className="space-y-1 text-sm">
          <p className="font-medium text-white">Server-Side Provider Secret Architecture</p>
          <p className="text-xs text-slate-300 leading-relaxed">
            For security, API keys are never entered, stored, or exposed in browser JavaScript or local storage. Configure <code className="font-mono text-violet-200">GEMINI_API_KEY</code> and optional <code className="font-mono text-violet-200">OPENAI_API_KEY</code> in your host environment or <strong>Settings &gt; Secrets</strong> panel, then restart and test below.
          </p>
        </div>
      </div>

      {/* Provider Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {(['gemini', 'openai'] as AIProviderId[]).map((p) => {
          const configured = Boolean(status?.providers[p]?.configured);
          const result = testResults[p];
          const isActive = provider === p;

          return (
            <div
              key={p}
              className={`glass-panel rounded-2xl p-5 space-y-4 border ${
                isActive ? 'border-[#8B5CF6]/55' : 'border-white/[0.08]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {p === 'gemini' ? 'Google Gemini' : 'OpenAI (ChatGPT)'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {p === 'gemini'
                      ? 'Powers chat, multimodal video/PDF, Search grounding, TTS & transcription'
                      : 'Powers GPT-4o, GPT-4o mini, and o3-mini chat, coding & vision'}
                  </p>
                </div>
                <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
                  {configured ? 'Secret Set' : 'Unset'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const first = models.find((m) => m.provider === p);
                    onChangeProviderModel(p, first?.id || (p === 'openai' ? 'gpt-4o-mini' : 'gemini-helium'));
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                    isActive
                      ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/55 text-white'
                      : 'bg-white/[0.05] border-white/[0.1] text-slate-300 hover:text-white'
                  }`}
                >
                  {isActive ? 'Active Default' : 'Set as Default'}
                </button>
                <button
                  type="button"
                  disabled={testing === p}
                  onClick={() => handleTest(p)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-45 cursor-pointer"
                >
                  {testing === p ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                  <span>Test Connection</span>
                </button>
              </div>

              {result && (
                <div
                  className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                    result.ok
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-red-500/10 border-red-500/30 text-red-200'
                  }`}
                >
                  {result.ok ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p>{result.message}</p>
                    {result.ok && (
                      <p className="text-[11px] opacity-80 mt-0.5 tabular-nums">
                        {result.model} · {result.latencyMs} ms
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Default Model Picker */}
      <div className="glass-panel rounded-2xl p-5 space-y-3">
        <h2 className="font-display text-lg font-semibold text-white">Default AI Model</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {models.map((m) => {
            const selected = model === m.id && provider === m.provider;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChangeProviderModel(m.provider, m.id)}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/55'
                    : 'bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-white truncate">{m.label}</span>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {m.tier === 'billing-required' ? 'Paid tier' : 'Standard'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {m.provider === 'openai' ? 'OpenAI' : 'Gemini'} · {m.capabilities.join(' · ')}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Server Capabilities Matrix */}
      <div className="glass-panel rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.07]">
          <h2 className="font-display text-lg font-semibold text-white">Processing Capabilities</h2>
        </div>
        <div className="divide-y divide-white/[0.06] text-sm">
          {[
            { name: 'FFmpeg Video Processing Engine', ok: status?.capabilities.ffmpeg, note: status?.capabilities.ffmpegVersion || 'Required for real MP4 editing' },
            { name: 'FFprobe Media Inspector', ok: status?.capabilities.ffprobe, note: 'Reads duration, codecs, FPS & resolution' },
            { name: 'Sharp Image Engine', ok: status?.capabilities.sharp, note: 'Resize, color, cutout & 1280×720 thumbnails' },
            { name: 'Google Search Grounding', ok: status?.capabilities.searchGrounding, note: 'Live web citations via GEMINI_API_KEY' },
            { name: 'Speech Synthesis (TTS) & Transcription', ok: status?.capabilities.tts, note: 'Gemini 3.8 TTS & 3.5 Transcribe' },
            { name: 'AI Image & Music Generation', ok: status?.capabilities.imageGen, note: 'Requires billing-enabled Gemini API key' },
          ].map((row) => (
            <div key={row.name} className="px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-white font-medium text-[13.5px]">{row.name}</p>
                <p className="text-xs text-slate-400 truncate max-w-lg">{row.note}</p>
              </div>
              <span className={`text-xs font-medium ${row.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
                {row.ok ? 'Ready' : 'Needs Setup'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Data Management */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <span className="text-xs text-emerald-300">{clearedMsg}</span>
        <button
          type="button"
          onClick={handleClearHistory}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium text-red-200 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear Local Chat History</span>
        </button>
      </div>
    </div>
  );
}
