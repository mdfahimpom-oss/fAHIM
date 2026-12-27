import { useCallback, useEffect, useState } from 'react';
import { Menu, Search } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { CommandHub } from './components/CommandHub';
import { ChatWorkspace } from './components/ChatWorkspace';
import { VideoStudio } from './components/VideoStudio';
import { ImageStudio } from './components/ImageStudio';
import { CodingStudio } from './components/CodingStudio';
import { VoiceStudio } from './components/VoiceStudio';
import { ToolSuite } from './components/ToolSuite';
import { SettingsView } from './components/SettingsView';
import { CreationsView } from './components/CreationsView';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { CommandPalette } from './components/CommandPalette';
import { fetchServerStatus } from './lib/api';
import { loadPrefs, savePrefs } from './lib/storage';
import type { AIProviderId, ServerStatus, StudioView } from './types/studio';

const VIEW_TITLES: Record<StudioView, string> = {
  hub: 'Command Hub',
  chat: 'AI Chat',
  video: 'AI Video Editor',
  'image-editor': 'AI Image Editor',
  'image-generator': 'AI Image Generator',
  voice: 'AI Voice Assistant',
  music: 'AI Music & Audio',
  coding: 'AI Code Generator',
  'website-builder': 'AI Website Builder',
  'app-builder': 'AI App Builder',
  pdf: 'AI PDF Analyzer',
  translator: 'AI Translator',
  writing: 'AI Writing Assistant',
  math: 'AI Math Solver',
  document: 'AI Document Generator',
  presentation: 'AI Presentation Maker',
  thumbnail: 'AI Thumbnail Maker',
  'bg-remover': 'AI Background Remover',
  summarizer: 'AI Summarizer',
  research: 'AI Web Research',
  'file-analyzer': 'AI File Analyzer',
  creations: 'My Creations',
  settings: 'AI Engine Settings',
};

export default function App() {
  const [activeView, setActiveView] = useState<StudioView>('hub');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [handoffPrompt, setHandoffPrompt] = useState<string>('');

  const [prefs, setPrefs] = useState(() => loadPrefs());

  const refreshStatus = useCallback(async () => {
    try {
      const s = await fetchServerStatus();
      setStatus(s);
    } catch {
      // Backend still starting or unreachable
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleChangeProviderModel = (provider: AIProviderId, model: string) => {
    const next = { ...prefs, provider, model };
    setPrefs(next);
    savePrefs(next);
  };

  const handleNavigate = (view: StudioView, initialPrompt?: string) => {
    if (initialPrompt) setHandoffPrompt(initialPrompt);
    setActiveView(view);
  };

  const consumePrompt = useCallback(() => setHandoffPrompt(''), []);

  const renderView = () => {
    switch (activeView) {
      case 'hub':
        return (
          <CommandHub
            status={status}
            provider={prefs.provider}
            model={prefs.model}
            onNavigate={handleNavigate}
          />
        );
      case 'chat':
        return (
          <ChatWorkspace
            provider={prefs.provider}
            model={prefs.model}
            models={status?.models ?? []}
            onChangeProviderModel={handleChangeProviderModel}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'video':
        return (
          <VideoStudio
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'image-editor':
        return (
          <ImageStudio
            key="image-editor"
            initialTab="editor"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'image-generator':
        return (
          <ImageStudio
            key="image-generator"
            initialTab="generate"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'thumbnail':
        return (
          <ImageStudio
            key="thumbnail"
            initialTab="thumbnail"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'bg-remover':
        return (
          <ImageStudio
            key="bg-remover"
            initialTab="bg-remover"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'coding':
        return (
          <CodingStudio
            key="coding"
            defaultMode="website"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'website-builder':
        return (
          <CodingStudio
            key="website-builder"
            defaultMode="nextjs"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'app-builder':
        return (
          <CodingStudio
            key="app-builder"
            defaultMode="android"
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
      case 'voice':
        return <VoiceStudio provider={prefs.provider} model={prefs.model} />;
      case 'creations':
        return <CreationsView onNavigate={handleNavigate} />;
      case 'settings':
        return (
          <SettingsView
            status={status}
            provider={prefs.provider}
            model={prefs.model}
            onChangeProviderModel={handleChangeProviderModel}
            onRefreshStatus={refreshStatus}
          />
        );
      default:
        return (
          <ToolSuite
            key={activeView}
            toolId={activeView}
            provider={prefs.provider}
            model={prefs.model}
            initialPrompt={handoffPrompt}
            onConsumePrompt={consumePrompt}
          />
        );
    }
  };

  return (
    <div className="relative h-screen flex bg-[#070710] text-white overflow-hidden">
      <AmbientBackdrop />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelect={(v) => setActiveView(v)}
      />

      <div className="relative z-10 h-full">
        <Sidebar
          activeView={activeView}
          onSelect={(v) => setActiveView(v)}
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      </div>

      <div className="relative z-10 flex-1 flex flex-col min-w-0 studio-grid-bg">
        {/* Clean Top Header */}
        <header className="h-16 px-4 sm:px-6 border-b border-white/[0.07] bg-[#070710]/85 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">Studio</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-white truncate whitespace-nowrap">
                {VIEW_TITLES[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Quick Jump</span>
              <kbd className="hidden md:inline text-[10px] font-mono text-slate-500 px-1 py-0.5 rounded bg-black/30">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] transition-colors cursor-pointer whitespace-nowrap"
            >
              {prefs.provider === 'openai' ? 'OpenAI' : 'Gemini'} · {prefs.model}
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main
          className={`flex-1 min-h-0 ${
            activeView === 'chat' ? 'overflow-hidden' : 'overflow-y-auto studio-scrollbar'
          }`}
        >
          {renderView()}
        </main>
      </div>
    </div>
  );
}
