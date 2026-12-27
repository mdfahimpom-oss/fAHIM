import { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Music,
  Send,
  Upload,
} from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';
import { apiPostJson, fileToBase64, formatBytes } from '../lib/api';
import type { AIProviderId, StudioView } from '../types/studio';

interface ToolSuiteProps {
  toolId: StudioView;
  provider: AIProviderId;
  model: string;
  initialPrompt?: string;
  onConsumePrompt?: () => void;
}

interface SlideDeck {
  deckTitle: string;
  subtitle: string;
  slides: Array<{
    title: string;
    kicker?: string;
    bullets: string[];
    speakerNotes?: string;
  }>;
}

const TOOL_CONFIG: Record<
  string,
  {
    title: string;
    desc: string;
    placeholder: string;
    system: string;
    enableSearch?: boolean;
    acceptFile?: string;
  }
> = {
  pdf: {
    title: 'AI PDF Analyzer',
    desc: 'Upload any PDF document to summarize, extract action items, translate, or ask questions directly.',
    placeholder: 'Ask a question about this PDF (e.g., Summarize the key findings and list action items)...',
    system: 'You are an expert document analyst. Read the attached PDF carefully and answer thoroughly with structured headings and bullet points.',
    acceptFile: 'application/pdf,.pdf',
  },
  translator: {
    title: 'AI Translator',
    desc: 'Natural, idiomatic translation across Bengali, English, Hindi, Arabic, Spanish, French, Japanese, and more.',
    placeholder: 'Paste text to translate...',
    system: 'You are a master multilingual translator specializing in natural Bengali and English translations. Preserve tone, nuance, and formatting.',
  },
  writing: {
    title: 'AI Writing Assistant',
    desc: 'Craft viral YouTube scripts, articles, emails, ad copy, captions, and storytelling in English or Bengali.',
    placeholder: 'What should I write? Include audience, tone, and approximate length...',
    system: 'You are an elite creative writer and copywriter. Deliver polished, ready-to-publish prose with zero fluff.',
  },
  math: {
    title: 'AI Math Solver',
    desc: 'Solve algebra, calculus, statistics, and physics problems step-by-step with clear verification.',
    placeholder: 'Enter an equation or word problem (e.g., Integrate x^2 * sin(x) dx)...',
    system: 'You are a rigorous mathematics professor. Show every algebraic step clearly, highlight the final answer, and double-check the solution.',
  },
  document: {
    title: 'AI Document Generator',
    desc: 'Generate structured reports, proposals, SOPs, business plans, and technical specs ready to export.',
    placeholder: 'Describe the document to create...',
    system: 'You are a senior executive technical writer. Produce a clean, complete Markdown document with sections, tables, and checklists.',
  },
  summarizer: {
    title: 'AI Summarizer',
    desc: 'Condense long articles, transcripts, meeting notes, and research text into clear key points.',
    placeholder: 'Paste long text or notes to summarize...',
    system: 'Produce a crisp Executive Summary, 5–7 Key Takeaways, and Next Actions.',
  },
  research: {
    title: 'AI Web Research',
    desc: 'Grounded real-time research powered by Google Search citations with clickable source links.',
    placeholder: 'Enter a research query (e.g., Latest breakthroughs in open-weight AI models)...',
    system: 'You are a rigorous research analyst. Synthesize verified facts clearly and cite sources accurately.',
    enableSearch: true,
  },
  'file-analyzer': {
    title: 'AI File Analyzer',
    desc: 'Upload CSV, JSON, code, PDF, audio, or images for instant structural analysis and insights.',
    placeholder: 'Ask what to inspect, audit, or extract from the uploaded file...',
    system: 'You are a principal data & systems analyst. Inspect the attached file deeply and deliver concrete insights, anomalies, and recommendations.',
    acceptFile: 'image/*,application/pdf,audio/*,.csv,.json,.txt,.md,.js,.ts,.py',
  },
};

export function ToolSuite({ toolId, provider, model, initialPrompt, onConsumePrompt }: ToolSuiteProps) {
  const [input, setInput] = useState(initialPrompt || '');
  const [targetLang, setTargetLang] = useState('Bengali');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState('');
  const [sources, setSources] = useState<Array<{ url: string; title?: string }>>([]);

  // File attachment state for PDF / File Analyzer
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    mimeType: string;
    size: number;
    type: 'image' | 'audio' | 'video' | 'document';
    data: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Music & Audio tool state
  const [audioStyle, setAudioStyle] = useState<'ambient' | 'lofi' | 'synthwave' | 'cinematic'>('ambient');
  const [audioDuration, setAudioDuration] = useState(12);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [lyriaPrompt, setLyriaPrompt] = useState('');
  const [lyriaLyrics, setLyriaLyrics] = useState('');

  // Presentation deck state
  const [slideCount, setSlideCount] = useState(6);
  const [slideLang, setSlideLang] = useState<'en' | 'bn'>('en');
  const [deck, setDeck] = useState<SlideDeck | null>(null);
  const [slideIdx, setSlideIdx] = useState(0);

  if (initialPrompt && initialPrompt !== input) {
    setInput(initialPrompt);
    onConsumePrompt?.();
  }

  // --- Dedicated Music & Audio Workbench ---
  if (toolId === 'music') {
    const handleSynth = async () => {
      setBusy(true);
      setError(null);
      try {
        const res = await apiPostJson<{ audioUrl: string }>('/api/audio/synthesize', {
          style: audioStyle,
          durationSec: audioDuration,
        });
        setAudioUrl(res.audioUrl);
        setLyriaLyrics('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Synthesis failed.');
      } finally {
        setBusy(false);
      }
    };

    const handleLyria = async () => {
      if (!lyriaPrompt.trim()) return;
      setBusy(true);
      setError(null);
      try {
        const res = await apiPostJson<{ audioUrl: string; lyrics: string }>('/api/audio/ai-music', {
          prompt: lyriaPrompt.trim(),
          model: 'lyria-3-clip-preview',
        });
        setAudioUrl(res.audioUrl);
        setLyriaLyrics(res.lyrics || '');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Lyria music generation failed.');
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Music &amp; Audio Studio</h1>
          <p className="text-sm text-slate-400 mt-1">
            Synthesize royalty-free MP3 background soundtracks with FFmpeg or generate 30s music clips via Lyria AI.
          </p>
        </div>

        {error && <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">{error}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">FFmpeg Soundtrack Generator</h2>
            <p className="text-xs text-slate-400">Works instantaneously on the server with zero external billing.</p>
            <div className="grid grid-cols-2 gap-2">
              {(['ambient', 'lofi', 'synthwave', 'cinematic'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setAudioStyle(s)}
                  className={`py-2 rounded-lg text-xs capitalize border cursor-pointer ${
                    audioStyle === s ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/60 text-white' : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <label className="block space-y-1 text-xs text-slate-400">
              <span>Duration ({audioDuration}s)</span>
              <input type="range" min={5} max={40} value={audioDuration} onChange={(e) => setAudioDuration(Number(e.target.value))} className="w-full accent-[#8B5CF6]" />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={handleSynth}
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-45 cursor-pointer"
            >
              {busy ? 'Rendering MP3...' : 'Generate MP3 Track'}
            </button>
          </div>

          <div className="glass-panel rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-lg font-semibold text-white">Lyria AI Music Clip</h2>
            <p className="text-xs text-slate-400">Generates 30-second AI music via `lyria-3-clip-preview` (requires billing-enabled key in Secrets).</p>
            <textarea
              rows={3}
              value={lyriaPrompt}
              onChange={(e) => setLyriaPrompt(e.target.value)}
              placeholder="e.g., Upbeat synth-pop intro beat for a tech YouTube channel..."
              className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white resize-none"
            />
            <button
              type="button"
              disabled={busy || !lyriaPrompt.trim()}
              onClick={handleLyria}
              className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.12] disabled:opacity-40 cursor-pointer"
            >
              Generate with Lyria AI
            </button>
          </div>
        </div>

        {audioUrl && (
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Music className="w-4 h-4 text-[#A855F7]" />
                <span>Generated Audio Ready</span>
              </div>
              <a
                href={`${audioUrl}?download=1`}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB]"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Audio</span>
              </a>
            </div>
            <audio key={audioUrl} src={audioUrl} controls className="w-full" />
            {lyriaLyrics && <MarkdownRenderer content={lyriaLyrics} />}
          </div>
        )}
      </div>
    );
  }

  // --- Dedicated Presentation Maker ---
  if (toolId === 'presentation') {
    const handleBuildDeck = async () => {
      if (!input.trim()) return;
      setBusy(true);
      setError(null);
      try {
        const res = await apiPostJson<SlideDeck>('/api/slides/generate', {
          topic: input.trim(),
          slideCount,
          language: slideLang,
          provider,
          model,
        });
        setDeck(res);
        setSlideIdx(0);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Slide generation failed.');
      } finally {
        setBusy(false);
      }
    };

    const downloadHtmlDeck = () => {
      if (!deck) return;
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>${deck.deckTitle}</title><style>body{margin:0;background:#070710;color:#fff;font-family:system-ui,sans-serif;padding:40px}section{max-width:900px;margin:0 auto 32px;padding:40px;border-radius:20px;background:#101022;border:1px solid rgba(139,92,246,.35)}h1{color:#a855f7}h2{margin:8px 0 20px}li{margin-bottom:10px;line-height:1.5}</style></head><body><section><h1>${deck.deckTitle}</h1><p>${deck.subtitle}</p></section>${deck.slides.map((s, i) => `<section><p style="color:#60a5fa">Slide ${i + 1}${s.kicker ? ` · ${s.kicker}` : ''}</p><h2>${s.title}</h2><ul>${s.bullets.map((b) => `<li>${b}</li>`).join('')}</ul></section>`).join('')}</body></html>`;
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${deck.deckTitle.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'deck'}.html`;
      a.click();
      URL.revokeObjectURL(url);
    };

    const cur = deck?.slides[slideIdx];
    return (
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Presentation Maker</h1>
          <p className="text-sm text-slate-400 mt-1">Generate polished multi-slide decks in English or Bengali and download as HTML.</p>
        </div>

        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Describe your presentation topic (e.g., Startup pitch deck for an AI Video SaaS)..."
            className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white resize-none"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value))}
              className="h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
            >
              {[4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>{n} slides</option>
              ))}
            </select>
            <select
              value={slideLang}
              onChange={(e) => setSlideLang(e.target.value as 'en' | 'bn')}
              className="h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
            >
              <option value="en">English</option>
              <option value="bn">Bengali (বাংলা)</option>
            </select>
            <button
              type="button"
              disabled={busy || !input.trim()}
              onClick={handleBuildDeck}
              className="ml-auto inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-45 cursor-pointer"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>{busy ? 'Generating Deck...' : 'Create Slides'}</span>
            </button>
          </div>
        </div>

        {error && <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">{error}</div>}

        {deck && cur && (
          <div className="space-y-4">
            <div className="rounded-3xl p-8 sm:p-12 bg-gradient-to-br from-[#120e29] via-[#0d0d1d] to-[#0a1632] border border-[#8B5CF6]/35 min-h-[320px] flex flex-col justify-between">
              <div className="space-y-4">
                <p className="text-xs font-mono text-violet-300 tabular-nums">
                  Slide {slideIdx + 1} / {deck.slides.length}{cur.kicker ? ` · ${cur.kicker}` : ''}
                </p>
                <h2 className="font-display text-2xl sm:text-4xl font-bold text-white">{cur.title}</h2>
                <ul className="space-y-2.5 text-[15px] text-slate-200 pt-2">
                  {cur.bullets.map((b, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="text-[#A855F7]">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {cur.speakerNotes && (
                <p className="text-xs text-slate-400 pt-6 mt-6 border-t border-white/[0.08]">
                  Speaker notes: {cur.speakerNotes}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={slideIdx === 0}
                  onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                  className="p-2 rounded-lg bg-white/[0.06] border border-white/[0.1] text-white disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={slideIdx >= deck.slides.length - 1}
                  onClick={() => setSlideIdx((i) => Math.min(deck.slides.length - 1, i + 1))}
                  className="p-2 rounded-lg bg-white/[0.06] border border-white/[0.1] text-white disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <button
                type="button"
                onClick={downloadHtmlDeck}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download HTML Deck</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // --- Shared Dedicated Tool Workbench (PDF, Translator, Writing, Math, Document, Summarizer, Research, File Analyzer) ---
  const cfg = TOOL_CONFIG[toolId] || TOOL_CONFIG.writing;

  const handleFile = async (file: File) => {
    setError(null);
    if (file.size > 12 * 1024 * 1024) {
      setError('File exceeds the 12 MB limit for document analysis.');
      return;
    }
    const data = await fileToBase64(file);
    let type: 'image' | 'audio' | 'video' | 'document' = 'document';
    if (file.type.startsWith('image/')) type = 'image';
    else if (file.type.startsWith('audio/')) type = 'audio';
    else if (file.type.startsWith('video/')) type = 'video';
    setAttachedFile({ name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, type, data });
  };

  const handleRun = async () => {
    if (!input.trim() && !attachedFile) return;
    setBusy(true);
    setError(null);
    setOutput('');
    setSources([]);

    try {
      const promptText = toolId === 'translator'
        ? `Translate the following text naturally into ${targetLang}:\n\n${input.trim()}`
        : (input.trim() || 'Analyze this attached file thoroughly.');

      const res = await apiPostJson<{ text: string; sources?: Array<{ url: string; title?: string }> }>(
        '/api/chat',
        {
          provider,
          model,
          enableSearch: Boolean(cfg.enableSearch && provider === 'gemini'),
          systemInstruction: cfg.system,
          messages: [
            {
              role: 'user',
              text: promptText,
              attachments: attachedFile
                ? [{ type: attachedFile.type, mimeType: attachedFile.mimeType, data: attachedFile.data, name: attachedFile.name }]
                : undefined,
            },
          ],
        }
      );
      setOutput(res.text);
      setSources(res.sources || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportMd = () => {
    if (!output) return;
    const blob = new Blob([output], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${toolId}-output.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{cfg.title}</h1>
        <p className="text-sm text-slate-400 mt-1">{cfg.desc}</p>
      </div>

      <div className="glass-panel rounded-2xl p-5 space-y-4">
        {cfg.acceptFile && (
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept={cfg.acceptFile}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) handleFile(f);
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#A855F7]" />
              <span>{attachedFile ? 'Change File' : 'Upload File'}</span>
            </button>
            {attachedFile && (
              <span className="text-xs text-slate-300">
                {attachedFile.name} · {formatBytes(attachedFile.size)}
              </span>
            )}
          </div>
        )}

        {toolId === 'translator' && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Target Language:</span>
            {['Bengali', 'English', 'Hindi', 'Arabic', 'Spanish', 'French', 'Japanese'].map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setTargetLang(lang)}
                className={`px-3 py-1 rounded-lg text-xs border cursor-pointer ${
                  targetLang === lang
                    ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/55 text-white'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        )}

        <textarea
          rows={5}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={cfg.placeholder}
          className="w-full p-3.5 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white placeholder:text-slate-500 resize-y focus:outline-none focus:border-[#8B5CF6]/60"
        />

        <div className="flex justify-end">
          <button
            type="button"
            disabled={busy || (!input.trim() && !attachedFile)}
            onClick={handleRun}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 disabled:opacity-45 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>{busy ? 'Running...' : 'Run Tool'}</span>
          </button>
        </div>
      </div>

      {error && <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">{error}</div>}

      {output && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <span className="text-xs font-medium text-violet-300">Result</span>
            <button
              type="button"
              onClick={handleExportMd}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .md</span>
            </button>
          </div>
          <MarkdownRenderer content={output} />
          {sources.length > 0 && (
            <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
              <p className="text-xs font-medium text-slate-400">Grounded Citations</p>
              <div className="flex flex-wrap gap-3">
                {sources.map((s, i) => (
                  <a
                    key={i}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-300 hover:text-blue-200 underline underline-offset-2"
                  >
                    <span>{s.title || s.url}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
