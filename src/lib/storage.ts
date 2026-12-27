import type { AIProviderId, ChatThread } from '../types/studio';

const THREADS_KEY = 'vip_fahim_threads_v1';
const PREFS_KEY = 'vip_fahim_prefs_v1';

export interface StudioPrefs {
  provider: AIProviderId;
  model: string;
  voiceLanguage: 'en-US' | 'bn-BD';
  voiceName: string;
}

export function loadThreads(): ChatThread[] {
  try {
    const raw = localStorage.getItem(THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveThreads(threads: ChatThread[]) {
  try {
    // Keep last 40 threads without bloating storage
    localStorage.setItem(THREADS_KEY, JSON.stringify(threads.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPrefs(): StudioPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        provider: p.provider === 'openai' ? 'openai' : 'gemini',
        model: typeof p.model === 'string' && p.model ? p.model : 'gemini-helium',
        voiceLanguage: p.voiceLanguage === 'bn-BD' ? 'bn-BD' : 'en-US',
        voiceName: typeof p.voiceName === 'string' ? p.voiceName : 'Kore',
      };
    }
  } catch {
    // ignore
  }
  return {
    provider: 'gemini',
    model: 'gemini-helium',
    voiceLanguage: 'en-US',
    voiceName: 'Kore',
  };
}

export function savePrefs(prefs: StudioPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}
