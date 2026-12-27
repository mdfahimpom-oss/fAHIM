import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Globe,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';
import { fileToBase64, formatBytes, streamChat } from '../lib/api';
import { loadThreads, saveThreads } from '../lib/storage';
import type {
  AIProviderId,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  ModelOption,
} from '../types/studio';

interface ChatWorkspaceProps {
  provider: AIProviderId;
  model: string;
  models: ModelOption[];
  onChangeProviderModel: (provider: AIProviderId, model: string) => void;
  initialPrompt?: string;
  onConsumePrompt?: () => void;
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ChatWorkspace({
  provider,
  model,
  models,
  onChangeProviderModel,
  initialPrompt,
  onConsumePrompt,
}: ChatWorkspaceProps) {
  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads());
  const [activeId, setActiveId] = useState<string | null>(() => loadThreads()[0]?.id ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [enableSearch, setEnableSearch] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    saveThreads(threads);
  }, [threads]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [threads, activeId, streaming]);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setInput(initialPrompt);
      onConsumePrompt?.();
    }
  }, [initialPrompt, onConsumePrompt]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeId) ?? null,
    [threads, activeId]
  );

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.messages.some((m) => m.text.toLowerCase().includes(q))
    );
  }, [threads, searchQuery]);

  const handleNewChat = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setActiveId(null);
    setAttachments([]);
    setError(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of files.slice(0, 3)) {
      if (file.size > 12 * 1024 * 1024) {
        setError(`"${file.name}" exceeds the 12 MB chat attachment limit. Use Video Studio for large videos.`);
        continue;
      }
      try {
        const data = await fileToBase64(file);
        let type: ChatAttachment['type'] = 'document';
        if (file.type.startsWith('image/')) type = 'image';
        else if (file.type.startsWith('audio/')) type = 'audio';
        else if (file.type.startsWith('video/')) type = 'video';
        setAttachments((prev) => [
          ...prev,
          {
            id: makeId(),
            type,
            mimeType: file.type || 'application/octet-stream',
            name: file.name,
            data,
            size: file.size,
          },
        ]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to attach file.');
      }
    }
  };

  const sendMessage = async (overrideText?: string, regenerateTarget?: ChatThread) => {
    const text = (overrideText ?? input).trim();
    if ((!text && attachments.length === 0) || streaming) return;

    setError(null);
    const currentAttachments = regenerateTarget ? [] : [...attachments];
    if (!regenerateTarget) {
      setInput('');
      setAttachments([]);
    }

    let threadId = regenerateTarget?.id ?? activeId;
    let baseMessages: ChatMessage[] = [];

    if (regenerateTarget) {
      baseMessages = [...regenerateTarget.messages];
    } else if (!threadId) {
      threadId = makeId();
      const newThread: ChatThread = {
        id: threadId,
        title: text.slice(0, 48) || (currentAttachments[0]?.name ?? 'New Conversation'),
        updatedAt: Date.now(),
        messages: [],
      };
      setThreads((prev) => [newThread, ...prev]);
      setActiveId(threadId);
    } else {
      const existing = threads.find((t) => t.id === threadId);
      baseMessages = existing ? [...existing.messages] : [];
    }

    const userMsg: ChatMessage | null = regenerateTarget
      ? null
      : {
          id: makeId(),
          role: 'user',
          text: text || 'Analyze the attached file(s).',
          createdAt: Date.now(),
          attachments: currentAttachments.map((a) => ({
            id: a.id,
            type: a.type,
            name: a.name,
            mimeType: a.mimeType,
            size: a.size,
          })),
        };

    const assistantId = makeId();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      text: '',
      createdAt: Date.now(),
      model,
    };

    const historyForUI = userMsg ? [...baseMessages, userMsg, assistantMsg] : [...baseMessages, assistantMsg];

    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              title:
                t.messages.length === 0 && userMsg
                  ? (userMsg.text.slice(0, 48) || 'New Conversation')
                  : t.title,
              updatedAt: Date.now(),
              messages: historyForUI,
            }
          : t
      )
    );

    const apiMessages = (userMsg ? [...baseMessages, userMsg] : baseMessages).map((m, idx, arr) => {
      const isLatestUser = idx === arr.length - 1 && m.role === 'user' && currentAttachments.length > 0;
      return {
        role: m.role,
        text: m.text,
        attachments: isLatestUser
          ? currentAttachments.map((a) => ({
              type: a.type,
              mimeType: a.mimeType,
              data: a.data,
              name: a.name,
            }))
          : undefined,
      };
    });

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    try {
      await streamChat({
        provider,
        model,
        enableSearch: provider === 'gemini' && enableSearch,
        systemInstruction:
          'You are 〆VIP FAHIM〆 AI, an expert senior AI engineer, creative director, video editor, and multilingual assistant (fluent in English and Bengali). Provide clear, accurate, actionable responses with clean Markdown formatting.',
        messages: apiMessages,
        signal: controller.signal,
        onDelta: (chunk) => {
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadId
                ? {
                    ...t,
                    messages: t.messages.map((m) =>
                      m.id === assistantId ? { ...m, text: m.text + chunk } : m
                    ),
                  }
                : t
            )
          );
        },
        onSources: (sources) => {
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadId
                ? {
                    ...t,
                    messages: t.messages.map((m) =>
                      m.id === assistantId ? { ...m, sources } : m
                    ),
                  }
                : t
            )
          );
        },
      });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Streaming failed.';
        setError(msg);
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.id === assistantId && !m.text
                      ? { ...m, text: `Error: ${msg}` }
                      : m
                  ),
                }
              : t
          )
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRegenerate = () => {
    if (!activeThread || streaming) return;
    const msgs = activeThread.messages;
    const lastUserIdx = [...msgs].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const cutIdx = msgs.length - 1 - lastUserIdx;
    const trimmedThread: ChatThread = {
      ...activeThread,
      messages: msgs.slice(0, cutIdx + 1),
    };
    const lastUserMsg = msgs[cutIdx];
    sendMessage(lastUserMsg.text, trimmedThread);
  };

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleDeleteThread = (id: string) => {
    setThreads((prev) => prev.filter((t) => t.id !== id));
    if (activeId === id) setActiveId(null);
  };

  const commitRename = (id: string) => {
    const clean = renameText.trim();
    if (clean) {
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title: clean } : t)));
    }
    setRenamingId(null);
  };

  return (
    <div className="flex h-[calc(100vh-4rem)] overflow-hidden">
      {/* Conversation History Panel */}
      <div className="hidden md:flex flex-col w-64 shrink-0 border-r border-white/[0.07] bg-[#080812]">
        <div className="p-3 space-y-2 border-b border-white/[0.07]">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-medium text-white bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] hover:brightness-110 transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats..."
              className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]/50"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1 studio-scrollbar">
          {filteredThreads.map((t) => (
            <div
              key={t.id}
              className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                t.id === activeId ? 'bg-white/[0.09] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              {renamingId === t.id ? (
                <input
                  autoFocus
                  value={renameText}
                  onChange={(e) => setRenameText(e.target.value)}
                  onBlur={() => commitRename(t.id)}
                  onKeyDown={(e) => e.key === 'Enter' && commitRename(t.id)}
                  className="flex-1 bg-black/50 text-xs text-white px-1.5 py-0.5 rounded border border-[#8B5CF6]/50 focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveId(t.id)}
                  className="flex-1 text-left text-xs truncate cursor-pointer"
                >
                  {t.title}
                </button>
              )}
              <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  aria-label="Rename chat"
                  onClick={() => {
                    setRenamingId(t.id);
                    setRenameText(t.title);
                  }}
                  className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                >
                  <Edit3 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  aria-label="Delete chat"
                  onClick={() => handleDeleteThread(t.id)}
                  className="p-1 rounded hover:bg-red-500/20 text-slate-400 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
          {filteredThreads.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-slate-500">No conversations yet.</p>
          )}
        </div>
      </div>

      {/* Main Chat Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 border-b border-white/[0.07] bg-[#0a0a16]/80">
          <div className="flex items-center gap-2 min-w-0">
            <select
              value={`${provider}::${model}`}
              onChange={(e) => {
                const [p, m] = e.target.value.split('::');
                onChangeProviderModel(p as AIProviderId, m);
              }}
              className="h-8 px-2.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-xs text-white focus:outline-none focus:border-[#8B5CF6]/60 cursor-pointer"
            >
              {models.map((m) => (
                <option key={m.id} value={`${m.provider}::${m.id}`} className="bg-[#0d0d1a]">
                  {m.provider === 'openai' ? 'OpenAI' : 'Gemini'} · {m.label}
                </option>
              ))}
            </select>
            {provider === 'gemini' && (
              <button
                type="button"
                onClick={() => setEnableSearch((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs border transition-colors cursor-pointer whitespace-nowrap ${
                  enableSearch
                    ? 'bg-[#2563EB]/25 border-[#2563EB]/60 text-blue-200'
                    : 'bg-white/[0.04] border-white/[0.08] text-slate-400 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Web Search</span>
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleNewChat}
            className="md:hidden inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs bg-white/[0.06] text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 studio-scrollbar">
          {!activeThread || activeThread.messages.length === 0 ? (
            <div className="max-w-2xl mx-auto py-16 text-center space-y-4">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white">
                How can I help you build today?
              </h2>
              <p className="text-sm text-slate-400">
                Ask questions in English or Bengali, attach images or PDFs, or enable Web Search for grounded citations.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-4 text-left">
                {[
                  'Write a Python FastAPI endpoint with JWT auth',
                  'একটি ইউটিউব চ্যানেলের জন্য ভাইরাল স্ক্রিপ্ট লেখো',
                  'Explain how FFmpeg libx264 CRF encoding works',
                  'Summarize the key steps to deploy Node.js on Railway',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.08] text-xs text-slate-200 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-3xl mx-auto space-y-6">
              {activeThread.messages.map((m, idx) => (
                <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div
                    className={
                      m.role === 'user'
                        ? 'max-w-[85%] rounded-2xl px-4 py-3 bg-gradient-to-br from-[#8B5CF6]/30 to-[#2563EB]/25 border border-[#8B5CF6]/35 text-white text-[14.5px] leading-relaxed'
                        : 'w-full space-y-2'
                    }
                  >
                    {m.role === 'user' ? (
                      <>
                        {m.attachments && m.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mb-2">
                            {m.attachments.map((att) => (
                              <span key={att.id} className="text-[11px] px-2 py-1 rounded bg-black/30 text-violet-200">
                                {att.name} · {formatBytes(att.size)}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{m.text}</p>
                      </>
                    ) : (
                      <div className="rounded-2xl px-5 py-4 bg-white/[0.03] border border-white/[0.07] space-y-3">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span>〆VIP FAHIM〆 AI · {m.model || model}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(m.id, m.text)}
                              className="p-1.5 rounded-md hover:bg-white/10 hover:text-white cursor-pointer"
                              title="Copy response"
                            >
                              {copiedId === m.id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            {idx === activeThread.messages.length - 1 && !streaming && (
                              <button
                                type="button"
                                onClick={handleRegenerate}
                                className="p-1.5 rounded-md hover:bg-white/10 hover:text-white cursor-pointer"
                                title="Regenerate response"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        {m.text ? (
                          <MarkdownRenderer content={m.text} />
                        ) : (
                          <p className="text-sm text-slate-400">Generating response...</p>
                        )}
                        {m.sources && m.sources.length > 0 && (
                          <div className="pt-3 border-t border-white/[0.07] space-y-1.5">
                            <p className="text-[11px] text-slate-400 font-medium">Sources</p>
                            <div className="flex flex-wrap gap-2">
                              {m.sources.map((src, i) => (
                                <a
                                  key={i}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs text-blue-300 hover:text-blue-200 underline underline-offset-2"
                                >
                                  <span className="truncate max-w-[200px]">{src.title || src.url}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Error banner */}
        {error && (
          <div className="mx-4 sm:mx-6 mb-2 px-3.5 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer */}
        <div className="px-4 sm:px-6 pb-4 pt-2 border-t border-white/[0.07] bg-[#090914]">
          <div className="max-w-3xl mx-auto space-y-2">
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/[0.1] text-xs text-slate-200"
                  >
                    <span className="truncate max-w-[180px]">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex items-end gap-2 p-2 rounded-2xl bg-white/[0.04] border border-white/[0.1] focus-within:border-[#8B5CF6]/60 transition-colors"
            >
              <input
                ref={fileRef}
                type="file"
                multiple
                accept="image/*,application/pdf,audio/*,video/*,.txt,.md,.csv,.json,.js,.ts,.py"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Attach file"
                className="p-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Message 〆VIP FAHIM〆 AI (English or Bengali)..."
                className="flex-1 bg-transparent resize-none max-h-36 py-2.5 px-1 text-sm text-white placeholder:text-slate-500 focus:outline-none studio-scrollbar"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-red-500/20 border border-red-500/40 text-xs font-medium text-red-200 hover:bg-red-500/30 cursor-pointer shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() && attachments.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#2563EB] text-xs font-medium text-white hover:brightness-110 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
