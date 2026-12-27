import type { AIProviderId, ChatAttachment, ServerStatus } from '../types/studio';

export async function fetchServerStatus(): Promise<ServerStatus> {
  const res = await fetch('/api/status');
  if (!res.ok) throw new Error('Unable to reach studio backend.');
  return res.json();
}

export async function testProvider(provider: AIProviderId) {
  const res = await fetch('/api/providers/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider }),
  });
  return res.json() as Promise<{
    ok: boolean;
    provider: AIProviderId;
    model: string;
    latencyMs: number;
    message: string;
  }>;
}

export interface StreamChatOptions {
  provider: AIProviderId;
  model: string;
  systemInstruction?: string;
  enableSearch?: boolean;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  messages: Array<{
    role: 'user' | 'assistant';
    text: string;
    attachments?: Array<Pick<ChatAttachment, 'type' | 'mimeType' | 'data' | 'name'>>;
  }>;
  signal?: AbortSignal;
  onDelta: (chunk: string) => void;
  onSources?: (sources: Array<{ url: string; title?: string }>) => void;
}

export async function streamChat(opts: StreamChatOptions): Promise<{
  model?: string;
  sources: Array<{ url: string; title?: string }>;
}> {
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: opts.signal,
    body: JSON.stringify({
      provider: opts.provider,
      model: opts.model,
      systemInstruction: opts.systemInstruction,
      enableSearch: opts.enableSearch,
      thinkingLevel: opts.thinkingLevel,
      messages: opts.messages,
    }),
  });

  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
    throw new Error(err.error || 'Streaming failed');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalModel: string | undefined;
  let sources: Array<{ url: string; title?: string }> = [];

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const raw = trimmed.slice(5).trim();
      if (!raw) continue;
      let parsed: {
        type: string;
        text?: string;
        sources?: Array<{ url: string; title?: string }>;
        model?: string;
        error?: string;
      };
      try {
        parsed = JSON.parse(raw);
      } catch {
        continue;
      }
      if (parsed.type === 'delta' && parsed.text) {
        opts.onDelta(parsed.text);
      } else if (parsed.type === 'sources' && parsed.sources) {
        sources = parsed.sources;
        opts.onSources?.(sources);
      } else if (parsed.type === 'done') {
        finalModel = parsed.model;
        if (parsed.sources?.length) {
          sources = parsed.sources;
          opts.onSources?.(sources);
        }
      } else if (parsed.type === 'error') {
        throw new Error(parsed.error || 'AI streaming error');
      }
    }
  }

  return { model: finalModel, sources };
}

export async function apiPostJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
