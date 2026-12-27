import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Music,
  RefreshCw,
  Search,
  Subtitles,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../lib/api';
import type { StudioView } from '../types/studio';

interface CreationItem {
  filename: string;
  kind: 'video' | 'image' | 'audio' | 'subtitle';
  size: number;
  createdAt: number;
  url: string;
}

interface CreationsViewProps {
  onNavigate: (view: StudioView) => void;
}

export function CreationsView({ onNavigate }: CreationsViewProps) {
  const [items, setItems] = useState<CreationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'video' | 'image' | 'audio' | 'subtitle'>('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadCreations = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/creations');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load gallery');
      setItems(data.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch creations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCreations();
  }, []);

  const handleDelete = async (filename: string) => {
    try {
      const res = await fetch(`/api/creations/${encodeURIComponent(filename)}`, { method: 'DELETE' });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Delete failed.');
      }
      setItems((prev) => prev.filter((i) => i.filename !== filename));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete file.');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (q && !item.filename.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, query]);

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">My Creations Gallery</h1>
          <p className="text-sm text-slate-400 mt-1">
            Preview, download, or clean up every video, image cutout, thumbnail, MP3 track, and subtitle exported from this session.
          </p>
        </div>
        <button
          type="button"
          onClick={loadCreations}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-white bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08]">
          {(['all', 'video', 'image', 'audio', 'subtitle'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                filter === tab
                  ? 'bg-[#8B5CF6]/25 text-white border border-[#8B5CF6]/45'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter exports..."
            className="w-full h-9 pl-8 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.09] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/55"
          />
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-7 h-7 animate-spin text-[#A855F7]" />
          <p className="text-sm">Loading exports...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/[0.14] bg-white/[0.02] p-14 text-center space-y-4">
          <FolderOpen className="w-9 h-9 mx-auto text-[#A855F7]" />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-semibold text-white">No exports here yet</h2>
            <p className="text-sm text-slate-400">
              Create a video edit, transparent image cutout, YouTube thumbnail, or soundtrack to see it stored here.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('video')}
              className="px-4 py-2 rounded-xl text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] cursor-pointer"
            >
              Open Video Studio
            </button>
            <button
              type="button"
              onClick={() => onNavigate('image-editor')}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] cursor-pointer"
            >
              Open Image Studio
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <div
              key={item.filename}
              className="glass-panel rounded-2xl overflow-hidden flex flex-col justify-between"
            >
              <div className="aspect-video bg-black/50 flex items-center justify-center overflow-hidden">
                {item.kind === 'video' ? (
                  <video src={item.url} controls preload="metadata" className="w-full h-full object-contain bg-black" />
                ) : item.kind === 'image' ? (
                  <img src={item.url} alt={item.filename} className="w-full h-full object-contain" />
                ) : item.kind === 'audio' ? (
                  <div className="p-5 w-full space-y-3 text-center">
                    <Music className="w-8 h-8 mx-auto text-[#A855F7]" />
                    <audio src={item.url} controls className="w-full" />
                  </div>
                ) : (
                  <div className="text-center space-y-2 text-slate-400">
                    <Subtitles className="w-8 h-8 mx-auto text-blue-400" />
                    <p className="text-xs">Subtitle file (.srt)</p>
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-white/[0.07] space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate font-mono">{item.filename}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums flex items-center gap-1.5">
                      {item.kind === 'video' ? (
                        <Film className="w-3 h-3" />
                      ) : item.kind === 'image' ? (
                        <ImageIcon className="w-3 h-3" />
                      ) : item.kind === 'audio' ? (
                        <Music className="w-3 h-3" />
                      ) : (
                        <Subtitles className="w-3 h-3" />
                      )}
                      <span>{item.kind}</span>
                      <span>·</span>
                      <span>{formatBytes(item.size)}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <a
                    href={`${item.url}?download=1`}
                    download={item.filename}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.filename)}
                    aria-label={`Delete ${item.filename}`}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
