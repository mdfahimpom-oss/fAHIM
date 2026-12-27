import { useMemo, useState } from 'react';
import JSZip from 'jszip';
import hljs from 'highlight.js';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode,
  Loader2,
  Monitor,
  Play,
  Smartphone,
  Sparkles,
  Tablet,
} from 'lucide-react';
import { apiPostJson } from '../lib/api';
import type { AIProviderId, GeneratedCodeFile, GeneratedProject } from '../types/studio';

interface CodingStudioProps {
  defaultMode?: 'website' | 'react' | 'nextjs' | 'python' | 'fastapi' | 'android' | 'debug' | 'explain';
  provider: AIProviderId;
  model: string;
  initialPrompt?: string;
  onConsumePrompt?: () => void;
}

const MODES = [
  { id: 'website', label: 'Website' },
  { id: 'react', label: 'React App' },
  { id: 'nextjs', label: 'Next.js' },
  { id: 'python', label: 'Python' },
  { id: 'fastapi', label: 'FastAPI' },
  { id: 'android', label: 'Android App' },
  { id: 'debug', label: 'Debug / Fix' },
  { id: 'explain', label: 'Explain Code' },
] as const;

export function CodingStudio({
  defaultMode = 'website',
  provider,
  model,
  initialPrompt,
  onConsumePrompt,
}: CodingStudioProps) {
  const [mode, setMode] = useState<string>(defaultMode);
  const [prompt, setPrompt] = useState(initialPrompt || '');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<GeneratedProject | null>(null);
  const [activeFileIndex, setActiveFileIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'preview' | 'code' | 'edit'>('preview');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [copied, setCopied] = useState(false);

  if (initialPrompt && initialPrompt !== prompt) {
    setPrompt(initialPrompt);
    onConsumePrompt?.();
  }

  const activeFile: GeneratedCodeFile | null = project?.files[activeFileIndex] ?? null;

  const highlightedHtml = useMemo(() => {
    if (!activeFile) return '';
    try {
      if (activeFile.language && hljs.getLanguage(activeFile.language)) {
        return hljs.highlight(activeFile.content, { language: activeFile.language }).value;
      }
      return hljs.highlightAuto(activeFile.content).value;
    } catch {
      return activeFile.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }, [activeFile]);

  const handleGenerate = async () => {
    if (!prompt.trim() || generating) return;
    setGenerating(true);
    setError(null);
    try {
      const data = await apiPostJson<GeneratedProject>('/api/code/generate', {
        prompt: prompt.trim(),
        mode,
        provider,
        model,
      });
      setProject(data);
      setActiveFileIndex(0);
      setViewMode(data.previewHtml ? 'preview' : 'code');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleFileContentChange = (value: string) => {
    if (!project) return;
    setProject({
      ...project,
      files: project.files.map((f, i) => (i === activeFileIndex ? { ...f, content: value } : f)),
    });
  };

  const handleDownloadZip = async () => {
    if (!project) return;
    const zip = new JSZip();
    for (const f of project.files) {
      zip.file(f.path.replace(/^\/+/, ''), f.content);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.projectName.toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'vip-fahim-project'}.zip`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyFile = async () => {
    if (!activeFile) return;
    await navigator.clipboard.writeText(activeFile.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-8 py-6 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AI Coding &amp; App Builder Studio</h1>
          <p className="text-sm text-slate-400 mt-1">
            Generate complete multi-file websites, React/Next.js apps, Python/FastAPI backends, and Android starters with live preview and ZIP download.
          </p>
        </div>
        {project && (
          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Project ZIP</span>
          </button>
        )}
      </div>

      {/* Mode Selector + Prompt Bar */}
      <div className="glass-panel rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                mode === m.id
                  ? 'bg-[#8B5CF6]/25 border-[#8B5CF6]/55 text-white'
                  : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <textarea
            rows={2}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe what to build, debug, or explain (e.g., Build a sleek crypto portfolio tracker with charts and dark glass UI)..."
            className="flex-1 p-3 rounded-xl bg-black/40 border border-white/[0.1] text-sm text-white placeholder:text-slate-500 resize-none focus:outline-none focus:border-[#8B5CF6]/60"
          />
          <button
            type="button"
            disabled={generating || !prompt.trim()}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 disabled:opacity-45 cursor-pointer shrink-0 whitespace-nowrap"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{generating ? 'Building...' : 'Generate Project'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
          {error}
        </div>
      )}

      {!project ? (
        <div className="rounded-2xl border border-dashed border-white/[0.14] bg-white/[0.02] p-12 text-center space-y-3">
          <Code2 className="w-8 h-8 mx-auto text-[#A855F7]" />
          <p className="text-sm text-slate-300">
            Describe any website, app, API, or code bug above to generate a complete editable multi-file workspace.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {[
              'Modern agency landing page with animated pricing',
              'FastAPI REST backend for a todo app with JWT auth',
              'Interactive Pomodoro timer web app with dark UI',
            ].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPrompt(s)}
                className="px-3 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[520px]">
          {/* File Explorer */}
          <div className="lg:col-span-3 rounded-2xl bg-[#0b0b16] border border-white/[0.08] overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-white/[0.07]">
              <h2 className="font-display text-sm font-semibold text-white truncate">{project.projectName}</h2>
              <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{project.summary}</p>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-0.5 studio-scrollbar">
              {project.files.map((file, idx) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => {
                    setActiveFileIndex(idx);
                    if (viewMode === 'preview') setViewMode('code');
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left text-xs font-mono transition-colors cursor-pointer ${
                    idx === activeFileIndex
                      ? 'bg-[#8B5CF6]/20 text-white border border-[#8B5CF6]/35'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <FileCode className="w-3.5 h-3.5 shrink-0 text-[#A855F7]" />
                  <span className="truncate">{file.path}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Code / Edit / Preview Pane */}
          <div className="lg:col-span-9 rounded-2xl bg-[#05050c] border border-white/[0.08] overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-white/[0.07] bg-[#0c0c18]">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    viewMode === 'preview' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  <span>Live Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('code')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    viewMode === 'code' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Eye className="w-3 h-3" />
                  <span>Code</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('edit')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    viewMode === 'edit' ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Code2 className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              </div>
              {viewMode === 'preview' && (
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                  {[
                    { id: 'desktop' as const, icon: Monitor, label: 'Desktop preview' },
                    { id: 'tablet' as const, icon: Tablet, label: 'Tablet preview' },
                    { id: 'mobile' as const, icon: Smartphone, label: 'Mobile preview' },
                  ].map((d) => {
                    const Icon = d.icon;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        aria-label={d.label}
                        onClick={() => setPreviewDevice(d.id)}
                        className={`p-1.5 rounded-md cursor-pointer ${
                          previewDevice === d.id ? 'bg-[#8B5CF6]/30 text-white' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              )}
              {activeFile && (
                <button
                  type="button"
                  onClick={handleCopyFile}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-slate-300 bg-white/[0.05] hover:bg-white/[0.1] cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : activeFile.path}</span>
                </button>
              )}
            </div>

            <div className="flex-1 min-h-[460px] flex justify-center bg-[#090913]">
              {viewMode === 'preview' ? (
                <iframe
                  title="Live Project Preview"
                  sandbox="allow-scripts"
                  srcDoc={project.previewHtml}
                  className={`h-[520px] bg-white border-0 transition-all duration-200 ${
                    previewDevice === 'mobile'
                      ? 'w-[390px] max-w-full rounded-xl my-3 shadow-2xl'
                      : previewDevice === 'tablet'
                        ? 'w-[768px] max-w-full rounded-xl my-3 shadow-2xl'
                        : 'w-full'
                  }`}
                />
              ) : viewMode === 'edit' && activeFile ? (
                <textarea
                  value={activeFile.content}
                  onChange={(e) => handleFileContentChange(e.target.value)}
                  className="w-full h-[520px] p-4 bg-[#05050c] text-slate-100 font-mono text-[13px] leading-relaxed focus:outline-none resize-none studio-scrollbar"
                />
              ) : (
                <pre className="w-full h-[520px] p-4 overflow-auto font-mono text-[13px] leading-relaxed studio-scrollbar">
                  <code className="hljs" dangerouslySetInnerHTML={{ __html: highlightedHtml }} />
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
