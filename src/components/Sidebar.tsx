import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  Compass,
  FileText,
  Film,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  Languages,
  MessageSquare,
  Mic,
  Music,
  PenTool,
  Presentation,
  Scissors,
  Search,
  Settings,
  Sigma,
  Smartphone,
  Sparkles,
  Wand2,
  X,
  FileSpreadsheet,
  BookOpen,
} from 'lucide-react';
import { ALL_20_TOOLS, type StudioView } from '../types/studio';

interface SidebarProps {
  activeView: StudioView;
  onSelect: (view: StudioView) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const TOOL_ICONS: Record<StudioView, React.ComponentType<{ className?: string }>> = {
  hub: Compass,
  chat: MessageSquare,
  video: Film,
  'image-editor': ImageIcon,
  'image-generator': Sparkles,
  voice: Mic,
  music: Music,
  coding: Code2,
  'website-builder': Globe,
  'app-builder': Smartphone,
  pdf: FileText,
  translator: Languages,
  writing: PenTool,
  math: Sigma,
  document: BookOpen,
  presentation: Presentation,
  thumbnail: Layers,
  'bg-remover': Scissors,
  summarizer: Wand2,
  research: Search,
  'file-analyzer': FileSpreadsheet,
  creations: FolderOpen,
  settings: Settings,
};

const PRIMARY_ITEMS: Array<{ id: StudioView; label: string }> = [
  { id: 'hub', label: 'Command Hub' },
  { id: 'chat', label: 'AI Chat' },
  { id: 'video', label: 'Video Studio' },
  { id: 'image-editor', label: 'Image Studio' },
  { id: 'coding', label: 'Coding Studio' },
  { id: 'voice', label: 'Voice Studio' },
  { id: 'creations', label: 'My Creations' },
];

export function Sidebar({ activeView, onSelect, mobileOpen, onCloseMobile }: SidebarProps) {
  const [query, setQuery] = useState('');
  const [toolsExpanded, setToolsExpanded] = useState(true);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_20_TOOLS;
    return ALL_20_TOOLS.filter(
      (t) => t.name.toLowerCase().includes(q) || t.shortDesc.toLowerCase().includes(q)
    );
  }, [query]);

  const handleNav = (view: StudioView) => {
    onSelect(view);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#090914] border-r border-white/[0.08] w-[264px] shrink-0 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 h-16 border-b border-white/[0.07]">
        <button
          type="button"
          onClick={() => handleNav('hub')}
          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#2563EB] flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(139,92,246,0.4)]">
            <span className="font-display font-bold text-white text-sm">VF</span>
          </div>
          <span className="font-display font-semibold text-[15px] tracking-tight text-white truncate whitespace-nowrap">
            〆VIP FAHIM〆 AI
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Tool quick search */}
      <div className="px-3 pt-3 pb-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a tool..."
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/60 transition-colors"
          />
        </div>
      </div>

      {/* Navigation scroll area */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-5 studio-scrollbar">
        {!query.trim() && (
          <nav className="space-y-0.5" aria-label="Primary studios">
            {PRIMARY_ITEMS.map((item) => {
              const Icon = TOOL_ICONS[item.id];
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-r from-[#8B5CF6]/25 to-[#2563EB]/15 text-white border border-[#8B5CF6]/35'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.05] border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#A855F7]' : 'text-slate-400'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* All 20 AI Tools collapsible list */}
        <div>
          <button
            type="button"
            onClick={() => setToolsExpanded((v) => !v)}
            className="w-full flex items-center justify-between px-2 py-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <span>All 20 AI Tools</span>
            {toolsExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>

          {toolsExpanded && (
            <div className="mt-1 space-y-0.5">
              {filteredTools.map((tool) => {
                const Icon = TOOL_ICONS[tool.id];
                const active = activeView === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => handleNav(tool.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/[0.09] text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#A855F7]' : 'text-slate-500'}`} />
                    <span className="text-[12.5px] truncate">{tool.name}</span>
                  </button>
                );
              })}
              {filteredTools.length === 0 && (
                <p className="px-3 py-2 text-xs text-slate-500">No tools match "{query}".</p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Settings footer */}
      <div className="p-3 border-t border-white/[0.07]">
        <button
          type="button"
          onClick={() => handleNav('settings')}
          className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors cursor-pointer ${
            activeView === 'settings'
              ? 'bg-[#8B5CF6]/20 text-white border border-[#8B5CF6]/35'
              : 'text-slate-300 hover:text-white hover:bg-white/[0.05] border border-transparent'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0 text-[#A855F7]" />
          <span>AI Engine Settings</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-full shrink-0">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
