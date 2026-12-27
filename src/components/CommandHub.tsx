import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Code2,
  Film,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  Send,
  Sparkles,
} from 'lucide-react';
import { AIOrb } from './AIOrb';
import { MarkdownRenderer } from './MarkdownRenderer';
import { apiPostJson } from '../lib/api';
import {
  ALL_20_TOOLS,
  type AIProviderId,
  type OrbMode,
  type ServerStatus,
  type StudioView,
} from '../types/studio';

interface CommandHubProps {
  status: ServerStatus | null;
  provider: AIProviderId;
  model: string;
  onNavigate: (view: StudioView, initialPrompt?: string) => void;
}

interface TaskPlanResponse {
  target: string;
  title: string;
  summary: string;
  steps: string[];
  directAnswer?: string;
  codingPrompt?: string;
  imagePrompt?: string;
}

const TARGET_TO_VIEW: Record<string, StudioView> = {
  video_editor: 'video',
  image_editor: 'image-editor',
  image_generator: 'image-generator',
  thumbnail_maker: 'thumbnail',
  coding_studio: 'coding',
  website_builder: 'website-builder',
  app_builder: 'app-builder',
  voice_assistant: 'voice',
  music_audio: 'music',
  translator: 'translator',
  summarizer: 'summarizer',
  pdf_analyzer: 'pdf',
  web_research: 'research',
  math_solver: 'math',
  writing_assistant: 'writing',
  presentation_maker: 'presentation',
  document_generator: 'document',
  chat: 'chat',
};

const QUICK_COMMANDS = [
  'Build a modern SaaS landing page',
  'Make my video cinematic and viral',
  'Translate this to Bengali',
  'Create a YouTube thumbnail',
  'Research latest AI news',
  'Solve x² - 5x + 6 = 0',
];

export function CommandHub({ status, provider, model, onNavigate }: CommandHubProps) {
  const [command, setCommand] = useState('');
  const [running, setRunning] = useState(false);
  const [orbMode, setOrbMode] = useState<OrbMode>('idle');
  const [plan, setPlan] = useState<TaskPlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleExecute = async (rawText?: string) => {
    const text = (rawText ?? command).trim();
    if (!text || running) return;
    setError(null);
    setPlan(null);
    setRunning(true);
    setOrbMode('thinking');

    try {
      const result = await apiPostJson<TaskPlanResponse>('/api/task/plan', {
        instruction: text,
        provider,
        model,
      });
      setPlan(result);
      setOrbMode('speaking');
      setTimeout(() => setOrbMode('idle'), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to plan task.');
      setOrbMode('idle');
    } finally {
      setRunning(false);
    }
  };

  const launchPlannedTarget = () => {
    if (!plan) return;
    const view = TARGET_TO_VIEW[plan.target] || 'chat';
    onNavigate(view, plan.codingPrompt || plan.imagePrompt || command);
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-12">
      {/* Hero section with 3D AI Orb & Command Engine */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-medium text-violet-300/90 tracking-wide">
              All-in-One Creative &amp; Engineering Workspace
            </p>
            <h1 className="font-display text-[clamp(2.25rem,4.5vw,3.65rem)] font-bold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
              Talk, Edit, Code, and Execute with{' '}
              <span className="bg-gradient-to-r from-[#A855F7] via-[#8B5CF6] to-[#3B82F6] bg-clip-text text-transparent">
                〆VIP FAHIM〆 AI
              </span>
            </h1>
            <p className="text-[15.5px] text-slate-300 leading-relaxed max-w-xl">
              Direct one studio across real FFmpeg video editing, image cutouts, multi-file web &amp; app building, Bengali and English voice, and Gemini + OpenAI task execution.
            </p>
          </div>

          {/* Real AI Task Execution Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleExecute();
            }}
            className="glass-panel rounded-2xl p-2 flex items-center gap-2 focus-within:border-[#8B5CF6]/60 transition-colors"
          >
            <input
              type="text"
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="Ask or command in English or Bengali (e.g., Build a portfolio site, Edit my video)..."
              className="flex-1 bg-transparent px-3.5 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => onNavigate('voice')}
              aria-label="Open Voice Assistant"
              className="p-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="submit"
              disabled={running || !command.trim()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer shrink-0 whitespace-nowrap"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{running ? 'Routing' : 'Execute'}</span>
            </button>
          </form>

          {/* Suggested command triggers */}
          <div className="flex flex-wrap gap-2">
            {QUICK_COMMANDS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setCommand(sample);
                  handleExecute(sample);
                }}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.04] hover:bg-white/[0.09] hover:text-white border border-white/[0.07] transition-colors cursor-pointer"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {/* 3D Animated AI Orb */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center">
          <AIOrb mode={orbMode} size="lg" />
          <p className="text-xs text-slate-400 mt-2">
            Active Engine · {provider === 'openai' ? 'OpenAI' : 'Gemini'} · {model}
          </p>
        </div>
      </section>

      {/* Task Execution Result Card */}
      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {plan && (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel rounded-2xl p-6 space-y-4 border border-[#8B5CF6]/35"
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-violet-300">Execution Plan Ready</p>
              <h2 className="font-display text-xl font-semibold text-white">{plan.title}</h2>
              <p className="text-sm text-slate-300">{plan.summary}</p>
            </div>
            <button
              type="button"
              onClick={launchPlannedTarget}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
            >
              <span>Open Studio Tool</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
            {plan.steps.map((step, idx) => (
              <li
                key={idx}
                className="px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] text-xs text-slate-200 leading-relaxed"
              >
                <span className="font-mono text-violet-400 mr-2">{String(idx + 1).padStart(2, '0')}</span>
                {step}
              </li>
            ))}
          </ol>

          {plan.directAnswer && (
            <div className="pt-3 border-t border-white/[0.08]">
              <MarkdownRenderer content={plan.directAnswer} />
            </div>
          )}
        </motion.section>
      )}

      {/* Real Backend Capabilities Strip */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="px-4 py-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
          <p className="text-xs text-slate-400">Video Engine</p>
          <p className="text-sm font-semibold text-white mt-1 tabular-nums">
            {status?.capabilities.ffmpeg ? 'FFmpeg Ready' : 'Unavailable'}
          </p>
        </div>
        <div className="px-4 py-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
          <p className="text-xs text-slate-400">Image Engine</p>
          <p className="text-sm font-semibold text-white mt-1">
            {status?.capabilities.sharp ? 'Sharp Active' : 'Unavailable'}
          </p>
        </div>
        <div className="px-4 py-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
          <p className="text-xs text-slate-400">Google Gemini</p>
          <p className="text-sm font-semibold text-white mt-1">
            {status?.providers.gemini.configured ? 'Configured' : 'Missing Key'}
          </p>
        </div>
        <div className="px-4 py-3.5 rounded-xl bg-white/[0.025] border border-white/[0.07]">
          <p className="text-xs text-slate-400">OpenAI Adapter</p>
          <p className="text-sm font-semibold text-white mt-1">
            {status?.providers.openai.configured ? 'Configured' : 'Optional · Unset'}
          </p>
        </div>
      </section>

      {/* Core Studios Showcase */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 className="font-display text-2xl font-semibold text-white">Core Creative Studios</h2>
          <p className="text-xs text-slate-400">Real server-side pipelines</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[
            {
              id: 'video' as StudioView,
              icon: Film,
              title: 'AI Video Editor',
              desc: 'Upload MP4/MOV, direct edits in English or Bengali, apply cinematic grades, burn subtitles, reframe to 9:16 Shorts, and export real MP4.',
            },
            {
              id: 'image-editor' as StudioView,
              icon: ImageIcon,
              title: 'AI Image Studio',
              desc: 'Remove backgrounds to transparent PNG, color-correct, upscale 2×, build 1280×720 thumbnails, and invoke Gemini Vision & image models.',
            },
            {
              id: 'coding' as StudioView,
              icon: Code2,
              title: 'AI Coding Studio',
              desc: 'Generate complete multi-file websites, React, Next.js, Python, and FastAPI projects with live preview and downloadable ZIP export.',
            },
            {
              id: 'chat' as StudioView,
              icon: MessageSquare,
              title: 'AI Chat Workspace',
              desc: 'Streaming multi-turn conversations with persistent history, image & PDF attachments, syntax-highlighted code, and web citations.',
            },
            {
              id: 'voice' as StudioView,
              icon: Mic,
              title: 'Voice Assistant',
              desc: 'Real-time waveform visualization with Bengali and English speech input, natural Gemini TTS speech playback, and mute/stop controls.',
            },
            {
              id: 'research' as StudioView,
              icon: Sparkles,
              title: 'Web Research',
              desc: 'Grounded real-time research backed by live search citations and clickable source references across recent events and technical docs.',
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="group text-left p-5 rounded-2xl bg-[#0d0d1a]/80 border border-white/[0.08] hover:border-[#8B5CF6]/45 transition-all cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#8B5CF6]/20 to-[#2563EB]/20 border border-white/[0.09] flex items-center justify-center">
                    <Icon className="w-5 h-5 text-[#A855F7]" />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white">{card.title}</h3>
                  <p className="text-[13.5px] text-slate-400 leading-relaxed">{card.desc}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 group-hover:text-violet-200">
                  <span>Open Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Compact Directory of All 20 AI Tools */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <h2 className="font-display text-xl font-semibold text-white">All 20 Integrated Tools</h2>
          <p className="text-xs text-slate-400 tabular-nums">{ALL_20_TOOLS.length} tools available</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {ALL_20_TOOLS.map((tool, index) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => onNavigate(tool.id)}
              className="text-left px-4 py-3 rounded-xl bg-white/[0.025] hover:bg-white/[0.06] border border-white/[0.07] hover:border-[#8B5CF6]/35 transition-colors cursor-pointer"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-white truncate">{tool.name}</span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {String(index + 1).padStart(2, '0')}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1 truncate">{tool.shortDesc}</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
