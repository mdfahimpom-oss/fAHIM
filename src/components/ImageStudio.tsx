import { useRef, useState } from 'react';
import {
  Download,
  Eye,
  Image as ImageIcon,
  Layers,
  Loader2,
  Scissors,
  Sparkles,
  Upload,
} from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';
import { apiPostJson } from '../lib/api';
import type { AIProviderId } from '../types/studio';

interface ImageStudioProps {
  initialTab?: 'editor' | 'generate' | 'thumbnail' | 'bg-remover';
  provider: AIProviderId;
  model: string;
  initialPrompt?: string;
  onConsumePrompt?: () => void;
}

interface ImageAsset {
  filename: string;
  originalName: string;
  sourceDir?: 'uploads' | 'outputs';
  imageUrl: string;
  width?: number;
  height?: number;
  format?: string;
}

export function ImageStudio({
  initialTab = 'editor',
  provider,
  model,
  initialPrompt,
  onConsumePrompt,
}: ImageStudioProps) {
  const [tab, setTab] = useState<'editor' | 'generate' | 'thumbnail' | 'bg-remover'>(initialTab);
  const [source, setSource] = useState<ImageAsset | null>(null);
  const [output, setOutput] = useState<ImageAsset | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState('');
  const [appliedSteps, setAppliedSteps] = useState<string[]>([]);

  // Sharp editor options
  const [width, setWidth] = useState<string>('');
  const [height, setHeight] = useState<string>('');
  const [brightness, setBrightness] = useState(1);
  const [saturation, setSaturation] = useState(1);
  const [hue, setHue] = useState(0);
  const [blur, setBlur] = useState(0);
  const [sharpen, setSharpen] = useState(false);
  const [grayscale, setGrayscale] = useState(false);
  const [upscale, setUpscale] = useState(false);
  const [format, setFormat] = useState<'png' | 'jpeg' | 'webp'>('png');

  // Background remover options
  const [bgTolerance, setBgTolerance] = useState(46);
  const [bgReplaceColor, setBgReplaceColor] = useState('');

  // AI Image Generate / Edit
  const [genPrompt, setGenPrompt] = useState(initialPrompt || '');
  const [genAspect, setGenAspect] = useState<'1:1' | '16:9' | '9:16' | '4:3'>('16:9');
  const [aiEditPrompt, setAiEditPrompt] = useState('');

  // YouTube Thumbnail Maker
  const [thumbHeadline, setThumbHeadline] = useState('BUILD AI APPS FAST');
  const [thumbSubtitle, setThumbSubtitle] = useState('Full-Stack Studio · Video · Code · Voice');
  const [thumbBadge, setThumbBadge] = useState('NEW 2026');
  const [thumbAccent, setThumbAccent] = useState('#8B5CF6');
  const [compareMode, setCompareMode] = useState(false);
  const [splitPct, setSplitPct] = useState(50);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (initialPrompt && initialPrompt !== genPrompt) {
    setGenPrompt(initialPrompt);
    onConsumePrompt?.();
  }

  const handleUpload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await fetch('/api/image/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      setSource({
        filename: data.filename,
        originalName: data.originalName,
        imageUrl: data.imageUrl,
        width: data.meta?.width,
        height: data.meta?.height,
        format: data.meta?.format,
      });
      setOutput(null);
      setAnalysis('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSample = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiPostJson<{
        filename: string;
        originalName: string;
        sourceDir: 'outputs';
        imageUrl: string;
        meta: { width: number; height: number; format: string };
      }>('/api/image/sample', {});
      setSource({
        filename: data.filename,
        originalName: data.originalName,
        sourceDir: data.sourceDir,
        imageUrl: data.imageUrl,
        width: data.meta.width,
        height: data.meta.height,
        format: data.meta.format,
      });
      setOutput(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create sample image.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyEdit = async (removeBgMode = false) => {
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiPostJson<{
        filename: string;
        imageUrl: string;
        width: number;
        height: number;
        format: string;
        appliedSteps: string[];
      }>('/api/image/edit', {
        filename: source.filename,
        sourceDir: source.sourceDir,
        options: {
          width: width ? Number(width) : undefined,
          height: height ? Number(height) : undefined,
          brightness,
          saturation,
          hue,
          blur,
          sharpen,
          grayscale,
          upscale,
          format,
          removeBackground: removeBgMode,
          bgTolerance,
          bgReplaceColor: removeBgMode && bgReplaceColor ? bgReplaceColor : undefined,
        },
      });
      setOutput({
        filename: data.filename,
        originalName: data.filename,
        sourceDir: 'outputs',
        imageUrl: data.imageUrl,
        width: data.width,
        height: data.height,
        format: data.format,
      });
      setAppliedSteps(data.appliedSteps);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image processing failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyze = async () => {
    if (!source) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiPostJson<{ text: string }>('/api/image/analyze', {
        filename: source.filename,
        sourceDir: source.sourceDir,
        provider,
        model,
      });
      setAnalysis(data.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vision analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!genPrompt.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiPostJson<{
        filename: string;
        imageUrl: string;
        model: string;
      }>('/api/image/ai-generate', {
        prompt: genPrompt.trim(),
        aspectRatio: genAspect,
      });
      setOutput({
        filename: data.filename,
        originalName: data.filename,
        sourceDir: 'outputs',
        imageUrl: data.imageUrl,
      });
      setAppliedSteps([`Generated with ${data.model}`]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI image generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAiEdit = async () => {
    if (!source || !aiEditPrompt.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const data = await apiPostJson<{ filename: string; imageUrl: string; model: string }>(
        '/api/image/ai-edit',
        {
          filename: source.filename,
          sourceDir: source.sourceDir,
          prompt: aiEditPrompt.trim(),
        }
      );
      setOutput({
        filename: data.filename,
        originalName: data.filename,
        sourceDir: 'outputs',
        imageUrl: data.imageUrl,
      });
      setAppliedSteps([`AI edited with ${data.model}`]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI image edit failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleMakeThumbnail = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await apiPostJson<{ filename: string; imageUrl: string; width: number; height: number }>(
        '/api/image/thumbnail',
        {
          headline: thumbHeadline,
          subtitle: thumbSubtitle,
          badgeText: thumbBadge,
          accentColor: thumbAccent,
          baseFilename: source?.filename,
          sourceDir: source?.sourceDir,
        }
      );
      setOutput({
        filename: data.filename,
        originalName: data.filename,
        sourceDir: 'outputs',
        imageUrl: data.imageUrl,
        width: data.width,
        height: data.height,
        format: 'png',
      });
      setAppliedSteps(['Composited 1280×720 YouTube Thumbnail PNG']);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Thumbnail creation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Image Studio</h1>
          <p className="text-sm text-slate-400 mt-1">
            Real Sharp image processing, transparent background cutouts, 1280×720 YouTube thumbnails, Vision analysis, and AI generation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleUpload(f);
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={busy}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] cursor-pointer"
          >
            Load Sample Image
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Image</span>
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] w-fit">
        {[
          { id: 'editor' as const, label: 'Image Editor', icon: ImageIcon },
          { id: 'bg-remover' as const, label: 'Background Remover', icon: Scissors },
          { id: 'thumbnail' as const, label: 'Thumbnail Maker', icon: Layers },
          { id: 'generate' as const, label: 'AI Image Gen', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-[#8B5CF6]/25 text-white border border-[#8B5CF6]/45'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="xl:col-span-5 glass-panel rounded-2xl p-5 space-y-4">
          {tab === 'editor' && (
            <>
              <div className="grid grid-cols-2 gap-3 text-xs text-slate-400">
                <label className="space-y-1">
                  <span>Width (px)</span>
                  <input
                    type="number"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    placeholder="Auto"
                    className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span>Height (px)</span>
                  <input
                    type="number"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    placeholder="Auto"
                    className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs text-slate-400">
                <label className="space-y-1">
                  <span>Brightness ({brightness.toFixed(2)})</span>
                  <input type="range" min={0.5} max={1.8} step={0.05} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full accent-[#8B5CF6]" />
                </label>
                <label className="space-y-1">
                  <span>Saturation ({saturation.toFixed(2)})</span>
                  <input type="range" min={0} max={2.4} step={0.05} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full accent-[#8B5CF6]" />
                </label>
                <label className="space-y-1">
                  <span>Hue ({hue}°)</span>
                  <input type="range" min={-180} max={180} step={5} value={hue} onChange={(e) => setHue(Number(e.target.value))} className="w-full accent-[#8B5CF6]" />
                </label>
                <label className="space-y-1">
                  <span>Blur ({blur.toFixed(1)})</span>
                  <input type="range" min={0} max={10} step={0.5} value={blur} onChange={(e) => setBlur(Number(e.target.value))} className="w-full accent-[#8B5CF6]" />
                </label>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { label: 'Sharpen', active: sharpen, fn: () => setSharpen((v) => !v) },
                  { label: 'Grayscale', active: grayscale, fn: () => setGrayscale((v) => !v) },
                  { label: 'Upscale 2×', active: upscale, fn: () => setUpscale((v) => !v) },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={opt.fn}
                    className={`px-3 py-1.5 rounded-lg border cursor-pointer ${
                      opt.active ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/60 text-white' : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as 'png' | 'jpeg' | 'webp')}
                  className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/[0.1] text-white"
                >
                  <option value="png">PNG</option>
                  <option value="jpeg">JPEG</option>
                  <option value="webp">WebP</option>
                </select>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!source || busy}
                  onClick={() => handleApplyEdit(false)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-40 cursor-pointer"
                >
                  Apply Edits
                </button>
                <button
                  type="button"
                  disabled={!source || busy}
                  onClick={handleAnalyze}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] disabled:opacity-40 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>AI Analyze</span>
                </button>
              </div>

              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                <label className="text-xs text-slate-300">Gemini AI Photo Edit (optional)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={aiEditPrompt}
                    onChange={(e) => setAiEditPrompt(e.target.value)}
                    placeholder="e.g. Make the lighting moody neon purple"
                    className="flex-1 h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={!source || !aiEditPrompt.trim() || busy}
                    onClick={handleAiEdit}
                    className="px-3.5 h-9 rounded-lg text-xs font-medium text-white bg-[#8B5CF6]/30 border border-[#8B5CF6]/50 disabled:opacity-40 cursor-pointer"
                  >
                    AI Edit
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'bg-remover' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-300 leading-relaxed">
                Removes uniform or backdrop colors into a real transparent PNG cutout using Sharp RGBA distance keying. Best with clean studio, solid, or light backgrounds.
              </p>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Edge Tolerance ({bgTolerance})</span>
                <input
                  type="range"
                  min={15}
                  max={115}
                  value={bgTolerance}
                  onChange={(e) => setBgTolerance(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Replace Background Color (leave blank for transparent PNG)</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={bgReplaceColor}
                    onChange={(e) => setBgReplaceColor(e.target.value)}
                    placeholder="#070710"
                    className="flex-1 h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
                  />
                  {['', '#070710', '#8B5CF6', '#2563EB', '#ffffff'].map((hex) => (
                    <button
                      key={hex || 'none'}
                      type="button"
                      onClick={() => setBgReplaceColor(hex)}
                      className="w-9 h-9 rounded-lg border border-white/20 cursor-pointer"
                      style={{ background: hex || 'repeating-conic-gradient(#333 0% 25%, #555 0% 50%) 50% / 12px 12px' }}
                      title={hex || 'Transparent'}
                    />
                  ))}
                </div>
              </label>
              <button
                type="button"
                disabled={!source || busy}
                onClick={() => handleApplyEdit(true)}
                className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-40 cursor-pointer"
              >
                {busy ? 'Processing Cutout...' : 'Remove Background'}
              </button>
            </div>
          )}

          {tab === 'thumbnail' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Generates a sharp 1280×720 PNG thumbnail. Optionally upload a background photo first.
              </p>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Headline</span>
                <input
                  type="text"
                  value={thumbHeadline}
                  onChange={(e) => setThumbHeadline(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-sm text-white"
                />
              </label>
              <label className="block space-y-1 text-xs text-slate-400">
                <span>Subtitle</span>
                <input
                  type="text"
                  value={thumbSubtitle}
                  onChange={(e) => setThumbSubtitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-sm text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Badge Text</span>
                  <input
                    type="text"
                    value={thumbBadge}
                    onChange={(e) => setThumbBadge(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
                  />
                </label>
                <label className="space-y-1 text-xs text-slate-400">
                  <span>Accent Color</span>
                  <input
                    type="color"
                    value={thumbAccent}
                    onChange={(e) => setThumbAccent(e.target.value)}
                    className="w-full h-9 rounded-lg bg-black/40 border border-white/[0.1] p-1 cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Purple Neon', accent: '#8B5CF6', badge: 'NEW 2026' },
                  { label: 'Electric Blue', accent: '#2563EB', badge: 'PRO GUIDE' },
                  { label: 'Cyber Rose', accent: '#EC4899', badge: 'VIRAL' },
                  { label: 'Studio Amber', accent: '#F59E0B', badge: 'MUST WATCH' },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      setThumbAccent(p.accent);
                      setThumbBadge(p.badge);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 cursor-pointer"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.accent }} />
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleMakeThumbnail}
                className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-40 cursor-pointer"
              >
                {busy ? 'Compositing...' : 'Generate 1280×720 Thumbnail'}
              </button>
            </div>
          )}

          {tab === 'generate' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Calls Gemini image generation (`gemini-3.1-flash-lite-image`) directly from the backend. Requires a billing-enabled API key in Settings &gt; Secrets if quota-restricted.
              </p>
              <textarea
                rows={4}
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                placeholder="Describe the logo, artwork, or photo to generate..."
                className="w-full p-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white placeholder:text-slate-500 resize-none focus:outline-none focus:border-[#8B5CF6]/60"
              />
              <div className="flex gap-1.5">
                {(['1:1', '16:9', '9:16', '4:3'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setGenAspect(r)}
                    className={`flex-1 py-2 rounded-lg text-xs border cursor-pointer ${
                      genAspect === r
                        ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/60 text-white'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!genPrompt.trim() || busy}
                onClick={handleGenerate}
                className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] disabled:opacity-40 cursor-pointer"
              >
                {busy ? 'Generating Image...' : 'Generate Image'}
              </button>
            </div>
          )}
        </div>

        {/* Preview Column */}
        <div className="xl:col-span-7 space-y-4">
          {source && output && (
            <div className="flex items-center justify-between">
              <p className="text-xs text-slate-400">Preview Mode</p>
              <div className="flex p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setCompareMode(false)}
                  className={`px-3 py-1 rounded-md text-xs cursor-pointer ${!compareMode ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400'}`}
                >
                  Side by Side
                </button>
                <button
                  type="button"
                  onClick={() => setCompareMode(true)}
                  className={`px-3 py-1 rounded-md text-xs cursor-pointer ${compareMode ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400'}`}
                >
                  Before / After Slider
                </button>
              </div>
            </div>
          )}

          {compareMode && source && output ? (
            <div className="rounded-2xl bg-[#0b0b16] border border-white/[0.08] overflow-hidden">
              <div
                className="relative aspect-[16/10] w-full overflow-hidden select-none"
                style={{
                  backgroundImage:
                    'repeating-conic-gradient(rgba(255,255,255,0.06) 0% 25%, rgba(255,255,255,0.02) 0% 50%)',
                  backgroundSize: '18px 18px',
                }}
              >
                <img
                  src={output.imageUrl}
                  alt="After"
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                >
                  <img
                    src={source.imageUrl}
                    alt="Before"
                    className="w-full h-full object-contain bg-[#070710]"
                  />
                </div>
                <div
                  className="absolute inset-y-0 w-0.5 bg-[#A855F7] shadow-[0_0_12px_#A855F7] pointer-events-none"
                  style={{ left: `${splitPct}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={splitPct}
                  onChange={(e) => setSplitPct(Number(e.target.value))}
                  aria-label="Before and after comparison slider"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
                />
              </div>
              <div className="p-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Drag across image · Left: Original · Right: Processed</span>
                <a
                  href={`${output.imageUrl}?download=1`}
                  download={output.filename}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#0b0b16] border border-white/[0.08] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-xs text-slate-400">
                  <span className="text-white font-medium">Source Image</span>
                  {source?.width ? <span className="tabular-nums">{source.width}×{source.height}</span> : null}
                </div>
                <div className="aspect-[4/3] flex items-center justify-center bg-black/40 p-2">
                  {source ? (
                    <img src={source.imageUrl} alt={source.originalName} className="max-h-full max-w-full object-contain rounded" />
                  ) : (
                    <p className="text-xs text-slate-500">Upload an image or load sample</p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[#0b0b16] border border-white/[0.08] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-xs text-slate-400">
                  <span className="text-white font-medium">Processed Output</span>
                  {output?.width ? <span className="tabular-nums">{output.width}×{output.height}</span> : null}
                </div>
                <div
                  className="aspect-[4/3] flex items-center justify-center p-2"
                  style={{
                    backgroundImage:
                      'repeating-conic-gradient(rgba(255,255,255,0.06) 0% 25%, rgba(255,255,255,0.02) 0% 50%)',
                    backgroundSize: '18px 18px',
                  }}
                >
                  {busy ? (
                    <Loader2 className="w-7 h-7 text-[#A855F7] animate-spin" />
                  ) : output ? (
                    <img src={output.imageUrl} alt="Processed result" className="max-h-full max-w-full object-contain rounded" />
                  ) : (
                    <p className="text-xs text-slate-500">Output will appear here</p>
                  )}
                </div>
                {output && (
                  <div className="p-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-400 truncate max-w-[70%]">{appliedSteps.join(' · ')}</p>
                    <a
                      href={`${output.imageUrl}?download=1`}
                      download={output.filename}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {analysis && (
            <div className="glass-panel rounded-2xl p-5 space-y-2">
              <p className="text-xs font-medium text-violet-300">Vision Analysis</p>
              <MarkdownRenderer content={analysis} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
