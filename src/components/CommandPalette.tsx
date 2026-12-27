import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Compass, FolderOpen, Search, Settings } from 'lucide-react';
import { ALL_20_TOOLS, type StudioView } from '../types/studio';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelect: (view: StudioView) => void;
}

interface PaletteItem {
  id: StudioView;
  name: string;
  desc: string;
  group: string;
}

const ALL_ITEMS: PaletteItem[] = [
  { id: 'hub', name: 'Command Hub', desc: '3D AI Orb & Task Execution Router', group: 'Workspace' },
  { id: 'creations', name: 'My Creations Gallery', desc: 'Videos, images, audio & exports', group: 'Workspace' },
  { id: 'settings', name: 'AI Engine Settings', desc: 'Gemini, OpenAI & capability checks', group: 'Workspace' },
  ...ALL_20_TOOLS.map((t) => ({
    id: t.id,
    name: t.name,
    desc: t.shortDesc,
    group: 'AI Tools',
  })),
];

export function CommandPalette({ open, onClose, onSelect }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ALL_ITEMS;
    return ALL_ITEMS.filter(
      (i) => i.name.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const pick = (id: StudioView) => {
    onSelect(id);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      pick(filtered[activeIndex].id);
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={handleKeyDown}
            className="w-full max-w-xl rounded-2xl bg-[#0d0d1c]/95 border border-[#8B5CF6]/35 shadow-[0_24px_80px_rgba(0,0,0,0.65)] overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
              <Search className="w-4 h-4 text-[#A855F7] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to any studio or AI tool..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />
              <kbd className="text-[11px] font-mono text-slate-500 px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08]">
                Esc
              </kbd>
            </div>

            <div className="max-h-[360px] overflow-y-auto p-2 space-y-0.5 studio-scrollbar">
              {filtered.map((item, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => pick(item.id)}
                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-gradient-to-r from-[#8B5CF6]/25 to-[#2563EB]/20 text-white'
                        : 'text-slate-300 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {item.id === 'hub' ? (
                        <Compass className="w-4 h-4 text-[#A855F7] shrink-0" />
                      ) : item.id === 'creations' ? (
                        <FolderOpen className="w-4 h-4 text-blue-400 shrink-0" />
                      ) : item.id === 'settings' ? (
                        <Settings className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6]/80 shrink-0 ml-1.5 mr-1" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{item.name}</p>
                        <p className="text-xs text-slate-400 truncate">{item.desc}</p>
                      </div>
                    </div>
                    <ArrowRight className={`w-3.5 h-3.5 shrink-0 ${selected ? 'text-white' : 'text-slate-600'}`} />
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <p className="py-8 text-center text-xs text-slate-500">No matching studio or tool.</p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
