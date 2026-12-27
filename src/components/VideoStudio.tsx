import { useRef, useState } from 'react';
import {
  Download,
  Film,
  Loader2,
  Music,
  Play,
  Sparkles,
  Subtitles,
  Upload,
  Wand2,
} from 'lucide-react';
import { apiPostJson, formatBytes, formatDuration } from '../lib/api';
import type { AIProviderId, UploadedVideoAsset, VideoProbeInfo } from '../types/studio';

interface VideoStudioProps {
  provider: AIProviderId;
  model: string;
  initialPrompt?: string;
  onConsumePrompt?: () => void;
}

type AspectPreset = 'original' | '9:16' | '16:9' | '1:1' | '4:5';
type FilterPreset = 'none' | 'cinematic' | 'teal_orange' | 'noir' | 'vintage' | 'vivid' | 'cyber_glow';

interface RenderResult {
  outputUrl: string;
  outputFilename: string;
  srtUrl?: string | null;
  appliedSteps: string[];
  probe?: VideoProbeInfo;
}

const FILTERS: Array<{ id: FilterPreset; label: string }> = [
  { id: 'none', label: 'Original' },
  { id: 'cinematic', label: 'Cinematic Film' },
  { id: 'teal_orange', label: 'Teal & Orange' },
  { id: 'cyber_glow', label: 'Neon Cyber' },
  { id: 'vivid', label: 'Viral Vivid' },
  { id: 'vintage', label: 'Vintage Warm' },
  { id: 'noir', label: 'Noir B&W' },
];

export function VideoStudio({ provider, model, initialPrompt, onConsumePrompt }: VideoStudioProps) {
  const [video, setVideo] = useState<UploadedVideoAsset | null>(null);
  const [clips, setClips] = useState<UploadedVideoAsset[]>([]);
  const [uploading, setUploading] = useState(false);
  const [musicFile, setMusicFile] = useState<{ filename: string; originalName: string } | null>(null);

  const [aiCommand, setAiCommand] = useState(initialPrompt || '');
  const [planning, setPlanning] = useState(false);
  const [planSummary, setPlanSummary] = useState<{ summary: string; steps: string[] } | null>(null);

  // Real FFmpeg edit controls
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(10);
  const [speed, setSpeed] = useState(1);
  const [aspectRatio, setAspectRatio] = useState<AspectPreset>('original');
  const [filter, setFilter] = useState<FilterPreset>('cinematic');
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(1.08);
  const [saturation, setSaturation] = useState(1.1);
  const [sharpen, setSharpen] = useState(true);
  const [fadeInSec, setFadeInSec] = useState(0.5);
  const [fadeOutSec, setFadeOutSec] = useState(0.8);
  const [audioEnhance, setAudioEnhance] = useState(true);
  const [noiseReduction, setNoiseReduction] = useState(false);
  const [muteOriginal, setMuteOriginal] = useState(false);
  const [addAmbientMusic, setAddAmbientMusic] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.28);
  const [subtitleLanguage, setSubtitleLanguage] = useState<'en' | 'bn'>('en');
  const [subtitleText, setSubtitleText] = useState('');
  const [captionBannerText, setCaptionBannerText] = useState('');
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkPosition, setWatermarkPosition] = useState<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'>('bottom-right');
  const [transcribing, setTranscribing] = useState(false);

  // Render job state (SSE)
  const [rendering, setRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);
  const [renderStage, setRenderStage] = useState('');
  const [renderResult, setRenderResult] = useState<RenderResult | null>(null);
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const musicInputRef = useRef<HTMLInputElement | null>(null);

  if (initialPrompt && initialPrompt !== aiCommand) {
    setAiCommand(initialPrompt);
    onConsumePrompt?.();
  }

  const applyUploadedVideo = (asset: UploadedVideoAsset) => {
    setVideo(asset);
    setClips((prev) => {
      if (prev.some((c) => c.filename === asset.filename)) return prev;
      return [...prev, asset];
    });
    setStartSec(0);
    setEndSec(Number(asset.probe.duration.toFixed(1)));
    setRenderResult(null);
    setPlanSummary(null);
    setError(null);
  };

  const handleUploadVideo = async (file: File) => {
    setUploading(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('video', file);
      const res = await fetch('/api/video/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed.');
      applyUploadedVideo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload video.');
    } finally {
      setUploading(false);
    }
  };

  const handleGenerateSample = async () => {
    setUploading(true);
    setError(null);
    try {
      const data = await apiPostJson<UploadedVideoAsset>('/api/video/sample', {});
      applyUploadedVideo(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sample video creation failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadMusic = async (file: File) => {
    setError(null);
    try {
      const formData = new FormData();
      formData.append('audio', file);
      const res = await fetch('/api/video/music-upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Music upload failed.');
      setMusicFile({ filename: data.filename, originalName: data.originalName });
      setAddAmbientMusic(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Audio upload failed.');
    }
  };

  const handleAiPlan = async (autoExecute = false) => {
    if (!video || !aiCommand.trim()) return;
    setPlanning(true);
    setError(null);
    try {
      const res = await apiPostJson<{
        plan: {
          summary: string;
          steps: string[];
          settings: {
            startSec: number;
            endSec: number;
            speed: number;
            aspectRatio: AspectPreset;
            filter: FilterPreset;
            brightness: number;
            contrast: number;
            saturation: number;
            sharpen: boolean;
            fadeInSec: number;
            fadeOutSec: number;
            audioEnhance: boolean;
            noiseReduction: boolean;
            addAmbientMusic: boolean;
            captionBannerText: string;
            subtitleLanguage: 'en' | 'bn';
          };
        };
      }>('/api/video/plan', {
        instruction: aiCommand.trim(),
        filename: video.filename,
        sourceDir: video.sourceDir,
        provider,
        model,
      });

      const s = res.plan.settings;
      setPlanSummary({ summary: res.plan.summary, steps: res.plan.steps });
      setStartSec(s.startSec);
      setEndSec(s.endSec);
      setSpeed(s.speed);
      setAspectRatio(s.aspectRatio);
      setFilter(s.filter);
      setBrightness(s.brightness);
      setContrast(s.contrast);
      setSaturation(s.saturation);
      setSharpen(s.sharpen);
      setFadeInSec(s.fadeInSec);
      setFadeOutSec(s.fadeOutSec);
      setAudioEnhance(s.audioEnhance);
      setNoiseReduction(s.noiseReduction);
      setAddAmbientMusic(s.addAmbientMusic);
      setCaptionBannerText(s.captionBannerText || '');
      setSubtitleLanguage(s.subtitleLanguage || 'en');

      if (autoExecute) {
        await runRender({
          startSec: s.startSec,
          endSec: s.endSec,
          speed: s.speed,
          aspectRatio: s.aspectRatio,
          filter: s.filter,
          brightness: s.brightness,
          contrast: s.contrast,
          saturation: s.saturation,
          sharpen: s.sharpen,
          fadeInSec: s.fadeInSec,
          fadeOutSec: s.fadeOutSec,
          audioEnhance: s.audioEnhance,
          noiseReduction: s.noiseReduction,
          muteOriginal,
          addAmbientMusic: s.addAmbientMusic,
          musicVolume,
          subtitleText,
          subtitleLanguage: s.subtitleLanguage || 'en',
          captionBannerText: s.captionBannerText || '',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI Director could not build edit plan.');
    } finally {
      setPlanning(false);
    }
  };

  const handleAutoSubtitles = async () => {
    if (!video) return;
    setTranscribing(true);
    setError(null);
    try {
      const data = await apiPostJson<{ text: string; srt: string; model: string }>('/api/video/transcribe', {
        filename: video.filename,
        sourceDir: video.sourceDir,
        language: subtitleLanguage,
      });
      setSubtitleText(data.srt || data.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto-subtitle transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const runRender = async (overrideOptions?: Record<string, unknown>) => {
    if (!video || rendering) return;
    setRendering(true);
    setRenderProgress(2);
    setRenderStage('Starting FFmpeg job');
    setRenderResult(null);
    setError(null);

    try {
      const { jobId } = await apiPostJson<{ jobId: string }>('/api/video/edit', {
        filename: video.filename,
        sourceDir: video.sourceDir,
        musicFilename: musicFile?.filename,
        options: overrideOptions ?? {
          startSec,
          endSec,
          speed,
          aspectRatio,
          filter,
          brightness,
          contrast,
          saturation,
          sharpen,
          fadeInSec,
          fadeOutSec,
          audioEnhance,
          noiseReduction,
          muteOriginal,
          addAmbientMusic,
          musicVolume,
          subtitleText,
          subtitleLanguage,
          captionBannerText,
          watermarkText,
          watermarkPosition,
        },
      });

      const es = new EventSource(`/api/video/jobs/${jobId}/stream`);
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          setRenderProgress(data.percent ?? 0);
          setRenderStage(data.stage ?? '');
          if (data.status === 'completed') {
            setRenderResult({
              outputUrl: data.outputUrl,
              outputFilename: data.outputFilename,
              srtUrl: data.srtUrl,
              appliedSteps: data.appliedSteps || [],
              probe: data.probe,
            });
            setRendering(false);
            es.close();
          } else if (data.status === 'error') {
            setError(data.error || 'FFmpeg render failed.');
            setRendering(false);
            es.close();
          }
        } catch {
          // ignore parse error
        }
      };
      es.onerror = () => {
        setRendering(false);
        es.close();
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start video render.');
      setRendering(false);
    }
  };

  const handleMergeAll = async () => {
    if (clips.length < 2) return;
    setMerging(true);
    setError(null);
    try {
      const res = await apiPostJson<{ filename: string; videoUrl: string; probe: VideoProbeInfo }>(
        '/api/video/merge',
        { clips: clips.map((c) => ({ filename: c.filename, sourceDir: c.sourceDir })) }
      );
      applyUploadedVideo({
        filename: res.filename,
        originalName: `merged-${clips.length}-clips.mp4`,
        sourceDir: 'outputs',
        videoUrl: res.videoUrl,
        probe: res.probe,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Merge failed.');
    } finally {
      setMerging(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Video Editor Studio</h1>
          <p className="text-sm text-slate-400 mt-1">
            Real server-side FFmpeg &amp; FFprobe processing with Bengali &amp; English subtitles, Shorts reframing, filters, and audio enhancement.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) handleUploadVideo(f);
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={handleGenerateSample}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] transition-colors cursor-pointer"
          >
            <Film className="w-3.5 h-3.5 text-[#A855F7]" />
            <span>Load Sample Clip</span>
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 transition-all cursor-pointer"
          >
            {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            <span>{uploading ? 'Loading...' : 'Upload Video'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {!video ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) handleUploadVideo(f);
          }}
          className="rounded-2xl border border-dashed border-white/[0.16] bg-white/[0.02] p-12 text-center space-y-4"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#8B5CF6]/20 to-[#2563EB]/20 border border-white/[0.1] flex items-center justify-center">
            <Film className="w-7 h-7 text-[#A855F7]" />
          </div>
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-white">Drop an MP4, MOV, or WebM video</h2>
            <p className="text-sm text-slate-400">
              Or generate a real 12-second FFmpeg sample clip to test trimming, grading, subtitles, and 9:16 Shorts export immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Choose Video File</span>
            </button>
            <button
              type="button"
              onClick={handleGenerateSample}
              disabled={uploading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] cursor-pointer"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              <span>Generate Real Sample MP4</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left: Preview Monitors + AI Director */}
          <div className="xl:col-span-7 space-y-5">
            {/* Natural Language AI Director */}
            <div className="glass-panel rounded-2xl p-4 space-y-3">
              <label className="text-xs font-medium text-violet-300">
                AI Editing Director (English or Bengali)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={aiCommand}
                  onChange={(e) => setAiCommand(e.target.value)}
                  placeholder='e.g. "Make this video cinematic and viral" or "এই ভিডিওটা ৯:১৬ Shorts বানাও"'
                  className="flex-1 h-10 px-3.5 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/60"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={planning || !aiCommand.trim()}
                    onClick={() => handleAiPlan(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl text-xs font-medium text-white bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] cursor-pointer whitespace-nowrap disabled:opacity-45"
                  >
                    {planning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                    <span>Plan Edits</span>
                  </button>
                  <button
                    type="button"
                    disabled={planning || rendering || !aiCommand.trim()}
                    onClick={() => handleAiPlan(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 h-10 rounded-xl text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 cursor-pointer whitespace-nowrap disabled:opacity-45"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Auto Edit</span>
                  </button>
                </div>
              </div>
              {planSummary && (
                <div className="p-3 rounded-xl bg-[#8B5CF6]/10 border border-[#8B5CF6]/30 text-xs text-slate-200 space-y-1.5">
                  <p className="font-medium text-violet-200">{planSummary.summary}</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-300">
                    {planSummary.steps.map((s, i) => (
                      <span key={i}>• {s}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 1-Click Viral Templates + Visual Trim Timeline Bar */}
            <div className="glass-panel rounded-2xl p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">One-Click Presets</span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  Clip: {formatDuration(startSec)} – {formatDuration(endSec)} ({Math.max(0.5, endSec - startSec).toFixed(1)}s)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'Shorts 9:16',
                    apply: () => {
                      setAspectRatio('9:16');
                      setFilter('vivid');
                      setSharpen(true);
                      setFadeInSec(0.4);
                      setFadeOutSec(0.5);
                      setAudioEnhance(true);
                      setEndSec(Math.min(video.probe.duration, 30));
                    },
                  },
                  {
                    label: 'Cinematic Film',
                    apply: () => {
                      setAspectRatio('16:9');
                      setFilter('cinematic');
                      setContrast(1.12);
                      setSaturation(1.05);
                      setFadeInSec(0.8);
                      setFadeOutSec(1.0);
                      setSharpen(true);
                    },
                  },
                  {
                    label: 'Neon Cyber',
                    apply: () => {
                      setFilter('cyber_glow');
                      setContrast(1.16);
                      setSaturation(1.25);
                      setSharpen(true);
                    },
                  },
                  {
                    label: 'Podcast Clean',
                    apply: () => {
                      setFilter('none');
                      setAspectRatio('16:9');
                      setNoiseReduction(true);
                      setAudioEnhance(true);
                      setSpeed(1);
                    },
                  },
                  {
                    label: 'Vintage Reel',
                    apply: () => {
                      setFilter('vintage');
                      setAspectRatio('9:16');
                      setFadeInSec(0.6);
                      setFadeOutSec(0.8);
                    },
                  },
                ].map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={tpl.apply}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-200 bg-white/[0.05] hover:bg-[#8B5CF6]/25 border border-white/[0.09] hover:border-[#8B5CF6]/45 transition-colors cursor-pointer"
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>

              {/* Visual Trim Timeline */}
              <div className="space-y-2 pt-1">
                <div className="relative h-9 rounded-xl bg-black/50 border border-white/[0.09] overflow-hidden">
                  <div
                    className="absolute inset-y-0 bg-gradient-to-r from-[#8B5CF6]/45 to-[#2563EB]/45 border-x-2 border-[#A855F7]"
                    style={{
                      left: `${(startSec / Math.max(0.5, video.probe.duration)) * 100}%`,
                      width: `${Math.max(4, ((endSec - startSec) / Math.max(0.5, video.probe.duration)) * 100)}%`,
                    }}
                  />
                  <div className="absolute inset-0 flex items-center justify-between px-3 text-[10px] font-mono text-white/60 pointer-events-none tabular-nums">
                    <span>0:00</span>
                    <span>{formatDuration(video.probe.duration / 2)}</span>
                    <span>{formatDuration(video.probe.duration)}</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {[
                    { label: 'Full', s: 0, e: video.probe.duration },
                    { label: 'First 5s', s: 0, e: Math.min(5, video.probe.duration) },
                    { label: 'First 15s', s: 0, e: Math.min(15, video.probe.duration) },
                    { label: 'First 30s', s: 0, e: Math.min(30, video.probe.duration) },
                    {
                      label: 'Middle 10s',
                      s: Math.max(0, video.probe.duration / 2 - 5),
                      e: Math.min(video.probe.duration, video.probe.duration / 2 + 5),
                    },
                  ].map((b) => (
                    <button
                      key={b.label}
                      type="button"
                      onClick={() => {
                        setStartSec(Number(b.s.toFixed(1)));
                        setEndSec(Number(b.e.toFixed(1)));
                      }}
                      className="px-2.5 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.1] text-slate-300 border border-white/[0.07] cursor-pointer"
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Preview Players */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-[#0b0b16] border border-white/[0.08] overflow-hidden">
                <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-xs text-slate-400">
                  <span className="truncate font-medium text-white">Source · {video.originalName}</span>
                  <span className="tabular-nums shrink-0">{video.probe.width}×{video.probe.height}</span>
                </div>
                <video
                  key={video.videoUrl}
                  src={video.videoUrl}
                  controls
                  className="w-full max-h-[340px] bg-black object-contain"
                />
                <div className="px-3.5 py-2 text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                  <span>{formatDuration(video.probe.duration)}</span>
                  <span>·</span>
                  <span>{video.probe.fps} fps</span>
                  <span>·</span>
                  <span>{video.probe.videoCodec}</span>
                  <span>·</span>
                  <span>{formatBytes(video.probe.fileSize)}</span>
                  <span>·</span>
                  <span>{video.probe.hasAudio ? `Audio: ${video.probe.audioCodec}` : 'No audio'}</span>
                </div>
              </div>

              <div className="rounded-2xl bg-[#0b0b16] border border-white/[0.08] overflow-hidden flex flex-col">
                <div className="px-3.5 py-2 border-b border-white/[0.07] flex items-center justify-between text-xs text-slate-400">
                  <span className="font-medium text-white">Edited Export</span>
                  {renderResult?.probe && (
                    <span className="tabular-nums">
                      {renderResult.probe.width}×{renderResult.probe.height}
                    </span>
                  )}
                </div>
                {renderResult ? (
                  <>
                    <video
                      key={renderResult.outputUrl}
                      src={renderResult.outputUrl}
                      controls
                      className="w-full max-h-[340px] bg-black object-contain flex-1"
                    />
                    <div className="p-3 border-t border-white/[0.07] space-y-2.5">
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={`${renderResult.outputUrl}?download=1`}
                          download={renderResult.outputFilename}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download MP4</span>
                        </a>
                        {renderResult.srtUrl && (
                          <a
                            href={`${renderResult.srtUrl}?download=1`}
                            download
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1]"
                          >
                            <Subtitles className="w-3.5 h-3.5" />
                            <span>Download SRT</span>
                          </a>
                        )}
                      </div>
                      {renderResult.appliedSteps.length > 0 && (
                        <p className="text-[11px] text-slate-400">
                          Applied: {renderResult.appliedSteps.join(' · ')}
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-3">
                    {rendering ? (
                      <>
                        <Loader2 className="w-8 h-8 text-[#A855F7] animate-spin" />
                        <p className="text-sm font-medium text-white">{renderStage}</p>
                        <div className="w-full max-w-xs h-2 rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] transition-all duration-200"
                            style={{ width: `${renderProgress}%` }}
                          />
                        </div>
                        <p className="text-xs text-slate-400 tabular-nums">{renderProgress}%</p>
                      </>
                    ) : (
                      <p className="text-xs text-slate-500 max-w-xs">
                        Adjust your editing parameters on the right and click Render Edited MP4 to process with FFmpeg.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Multi-clip merge tray */}
            {clips.length > 1 && (
              <div className="rounded-xl p-4 bg-white/[0.03] border border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-300">
                  <span className="font-medium text-white">{clips.length} clips uploaded</span> — merge into a single MP4 timeline.
                </div>
                <button
                  type="button"
                  disabled={merging}
                  onClick={handleMergeAll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium text-white bg-white/[0.09] hover:bg-white/[0.15] cursor-pointer"
                >
                  {merging ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
                  <span>Merge Clips</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Precision FFmpeg Controls */}
          <div className="xl:col-span-5 glass-panel rounded-2xl p-5 space-y-5">
            {/* Aspect Ratio & Speed */}
            <div className="space-y-2.5">
              <label className="text-xs font-medium text-slate-300">Export Format</label>
              <div className="grid grid-cols-5 gap-1.5">
                {(['original', '9:16', '16:9', '1:1', '4:5'] as AspectPreset[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      aspectRatio === ar
                        ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/60 text-white'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                    }`}
                  >
                    {ar === 'original' ? 'Auto' : ar}
                  </button>
                ))}
              </div>
            </div>

            {/* Trim */}
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-slate-400">
                <span>Trim Start (s)</span>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, video.probe.duration - 0.5)}
                  step={0.5}
                  value={startSec}
                  onChange={(e) => setStartSec(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-white tabular-nums focus:outline-none focus:border-[#8B5CF6]/60"
                />
              </label>
              <label className="space-y-1 text-xs text-slate-400">
                <span>Trim End (s)</span>
                <input
                  type="number"
                  min={0.5}
                  max={video.probe.duration}
                  step={0.5}
                  value={endSec}
                  onChange={(e) => setEndSec(Number(e.target.value))}
                  className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-white tabular-nums focus:outline-none focus:border-[#8B5CF6]/60"
                />
              </label>
            </div>

            {/* Speed & Fades */}
            <div className="grid grid-cols-3 gap-3">
              <label className="space-y-1 text-xs text-slate-400">
                <span>Speed ({speed}×)</span>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
              <label className="space-y-1 text-xs text-slate-400">
                <span>Fade In ({fadeInSec}s)</span>
                <input
                  type="range"
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={fadeInSec}
                  onChange={(e) => setFadeInSec(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
              <label className="space-y-1 text-xs text-slate-400">
                <span>Fade Out ({fadeOutSec}s)</span>
                <input
                  type="range"
                  min={0}
                  max={2.5}
                  step={0.1}
                  value={fadeOutSec}
                  onChange={(e) => setFadeOutSec(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
            </div>

            {/* Cinematic Filters */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300">Cinematic Color Grade</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`py-1.5 px-2.5 rounded-lg text-xs border transition-colors cursor-pointer truncate ${
                      filter === f.id
                        ? 'bg-[#2563EB]/25 border-[#2563EB]/60 text-white'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Color correction sliders */}
            <div className="grid grid-cols-3 gap-3 text-xs text-slate-400">
              <label className="space-y-1">
                <span>Bright ({brightness.toFixed(2)})</span>
                <input
                  type="range"
                  min={-0.3}
                  max={0.3}
                  step={0.02}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
              <label className="space-y-1">
                <span>Contrast ({contrast.toFixed(2)})</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.6}
                  step={0.02}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
              <label className="space-y-1">
                <span>Sat ({saturation.toFixed(2)})</span>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={saturation}
                  onChange={(e) => setSaturation(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6]"
                />
              </label>
            </div>

            {/* Audio & Music Toggles */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <div className="flex flex-wrap gap-2 text-xs">
                {[
                  { label: 'Sharpen', active: sharpen, toggle: () => setSharpen((v) => !v) },
                  { label: 'Enhance Audio', active: audioEnhance, toggle: () => setAudioEnhance((v) => !v) },
                  { label: 'Noise Reduction', active: noiseReduction, toggle: () => setNoiseReduction((v) => !v) },
                  { label: 'Mute Original', active: muteOriginal, toggle: () => setMuteOriginal((v) => !v) },
                  {
                    label: 'Ambient BGM',
                    active: addAmbientMusic,
                    toggle: () => {
                      setAddAmbientMusic((v) => !v);
                      if (!addAmbientMusic) setMusicFile(null);
                    },
                  },
                ].map((t) => (
                  <button
                    key={t.label}
                    type="button"
                    onClick={t.toggle}
                    className={`px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                      t.active
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6]/55 text-violet-100'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={musicInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) handleUploadMusic(f);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => musicInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] cursor-pointer"
                >
                  <Music className="w-3.5 h-3.5 text-[#A855F7]" />
                  <span>{musicFile ? musicFile.originalName : 'Upload Background Music'}</span>
                </button>
                {(musicFile || addAmbientMusic) && (
                  <label className="flex items-center gap-2 text-xs text-slate-400 ml-auto">
                    <span>Vol</span>
                    <input
                      type="range"
                      min={0.05}
                      max={0.8}
                      step={0.05}
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(Number(e.target.value))}
                      className="w-20 accent-[#8B5CF6]"
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Subtitles & Header Caption */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <input
                type="text"
                value={captionBannerText}
                onChange={(e) => setCaptionBannerText(e.target.value)}
                placeholder="Optional top hook caption (supports Bengali & English)"
                className="w-full h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/60"
              />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setSubtitleLanguage('en')}
                    className={`px-2.5 py-1 rounded-md text-xs cursor-pointer ${
                      subtitleLanguage === 'en' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubtitleLanguage('bn')}
                    className={`px-2.5 py-1 rounded-md text-xs cursor-pointer ${
                      subtitleLanguage === 'bn' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400'
                    }`}
                  >
                    বাংলা
                  </button>
                </div>
                <button
                  type="button"
                  disabled={transcribing || !video.probe.hasAudio}
                  onClick={handleAutoSubtitles}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-violet-200 bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 border border-[#8B5CF6]/40 disabled:opacity-40 cursor-pointer"
                >
                  {transcribing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Subtitles className="w-3.5 h-3.5" />}
                  <span>Auto-Generate Subtitles</span>
                </button>
              </div>
              <textarea
                rows={3}
                value={subtitleText}
                onChange={(e) => setSubtitleText(e.target.value)}
                placeholder="Enter subtitle lines (one per line) or paste SRT. Bengali Unicode renders with Noto Sans Bengali."
                className="w-full p-2.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/60 resize-none font-mono"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <input
                  type="text"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder="Optional watermark (e.g. VIP FAHIM AI)"
                  className="sm:col-span-2 h-9 px-3 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/60"
                />
                <select
                  value={watermarkPosition}
                  onChange={(e) => setWatermarkPosition(e.target.value as 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right')}
                  className="h-9 px-2.5 rounded-lg bg-black/40 border border-white/[0.1] text-xs text-white"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-right">Top Right</option>
                  <option value="top-left">Top Left</option>
                </select>
              </div>
            </div>

            {/* Render Primary Action */}
            <button
              type="button"
              disabled={rendering}
              onClick={() => runRender()}
              className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              {rendering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Film className="w-4 h-4" />}
              <span>{rendering ? `Rendering MP4 (${renderProgress}%)` : 'Render Edited MP4'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
