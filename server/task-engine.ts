import { generateTextUnified, type AIProviderId } from './ai-providers.js';

export type TaskTarget =
  | 'video_editor'
  | 'image_editor'
  | 'image_generator'
  | 'thumbnail_maker'
  | 'coding_studio'
  | 'website_builder'
  | 'app_builder'
  | 'voice_assistant'
  | 'music_audio'
  | 'translator'
  | 'summarizer'
  | 'pdf_analyzer'
  | 'web_research'
  | 'math_solver'
  | 'writing_assistant'
  | 'presentation_maker'
  | 'document_generator'
  | 'chat';

export interface PlannedTask {
  target: TaskTarget;
  title: string;
  summary: string;
  steps: string[];
  directAnswer?: string;
  videoPlan?: {
    aspectRatio: 'original' | '9:16' | '16:9' | '1:1' | '4:5';
    filter: 'none' | 'cinematic' | 'teal_orange' | 'noir' | 'vintage' | 'vivid' | 'cyber_glow';
    speed: number;
    maxDurationSec: number;
    fadeInSec: number;
    fadeOutSec: number;
    audioEnhance: boolean;
    noiseReduction: boolean;
    addAmbientMusic: boolean;
    captionBannerText?: string;
    subtitleLanguage?: 'en' | 'bn';
  };
  codingPrompt?: string;
  imagePrompt?: string;
  thumbnailOptions?: { headline: string; subtitle: string; badgeText: string };
}

export async function planTaskExecution(options: {
  instruction: string;
  provider: AIProviderId;
  model?: string;
  hasVideo?: boolean;
  hasImage?: boolean;
  hasPdf?: boolean;
}): Promise<PlannedTask> {
  const schema = {
    type: 'object',
    properties: {
      target: {
        type: 'string',
        enum: [
          'video_editor',
          'image_editor',
          'image_generator',
          'thumbnail_maker',
          'coding_studio',
          'website_builder',
          'app_builder',
          'voice_assistant',
          'music_audio',
          'translator',
          'summarizer',
          'pdf_analyzer',
          'web_research',
          'math_solver',
          'writing_assistant',
          'presentation_maker',
          'document_generator',
          'chat',
        ],
      },
      title: { type: 'string' },
      summary: { type: 'string' },
      steps: { type: 'array', items: { type: 'string' } },
      directAnswer: { type: 'string' },
      codingPrompt: { type: 'string' },
      imagePrompt: { type: 'string' },
    },
    required: ['target', 'title', 'summary', 'steps'],
  };

  const result = await generateTextUnified({
    provider: options.provider,
    model: options.model,
    jsonSchema: schema,
    systemInstruction:
      'You are the Task Execution Router for VIP FAHIM AI STUDIO. Understand English and Bengali commands accurately. Pick the single best studio target tool, list 3-5 concrete execution steps, and if the user asked a direct Q&A/translation/math/writing question, also provide a complete directAnswer. Return valid JSON only.',
    messages: [
      {
        role: 'user',
        text: `User instruction: ${options.instruction}\nContext: hasVideo=${Boolean(options.hasVideo)}, hasImage=${Boolean(options.hasImage)}, hasPdf=${Boolean(options.hasPdf)}`,
      },
    ],
  });

  const parsed = JSON.parse(result.text) as PlannedTask;
  return parsed;
}

export async function planVideoEdit(options: {
  instruction: string;
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
  provider: AIProviderId;
  model?: string;
}): Promise<{
  summary: string;
  steps: string[];
  settings: {
    startSec: number;
    endSec: number;
    speed: number;
    aspectRatio: 'original' | '9:16' | '16:9' | '1:1' | '4:5';
    filter: 'none' | 'cinematic' | 'teal_orange' | 'noir' | 'vintage' | 'vivid' | 'cyber_glow';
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
}> {
  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      steps: { type: 'array', items: { type: 'string' } },
      settings: {
        type: 'object',
        properties: {
          startSec: { type: 'number' },
          endSec: { type: 'number' },
          speed: { type: 'number' },
          aspectRatio: { type: 'string', enum: ['original', '9:16', '16:9', '1:1', '4:5'] },
          filter: {
            type: 'string',
            enum: ['none', 'cinematic', 'teal_orange', 'noir', 'vintage', 'vivid', 'cyber_glow'],
          },
          brightness: { type: 'number' },
          contrast: { type: 'number' },
          saturation: { type: 'number' },
          sharpen: { type: 'boolean' },
          fadeInSec: { type: 'number' },
          fadeOutSec: { type: 'number' },
          audioEnhance: { type: 'boolean' },
          noiseReduction: { type: 'boolean' },
          addAmbientMusic: { type: 'boolean' },
          captionBannerText: { type: 'string' },
          subtitleLanguage: { type: 'string', enum: ['en', 'bn'] },
        },
        required: [
          'startSec', 'endSec', 'speed', 'aspectRatio', 'filter',
          'brightness', 'contrast', 'saturation', 'sharpen',
          'fadeInSec', 'fadeOutSec', 'audioEnhance', 'noiseReduction',
          'addAmbientMusic', 'captionBannerText', 'subtitleLanguage',
        ],
      },
    },
    required: ['summary', 'steps', 'settings'],
  };

  const res = await generateTextUnified({
    provider: options.provider,
    model: options.model,
    jsonSchema: schema,
    systemInstruction:
      'You are an expert AI video editor. Convert natural language instructions (in English or Bengali) into exact FFmpeg editing parameters. Respect video duration. For Shorts/Reels/TikTok use aspectRatio="9:16" and cap endSec to <=30s or requested length. For cinematic/viral look use filter="cinematic" or "teal_orange" or "vivid", sharpen=true, fadeInSec=0.6, fadeOutSec=0.8, audioEnhance=true. Detect Bengali text to set subtitleLanguage="bn".',
    messages: [
      {
        role: 'user',
        text: `Video metadata: duration=${options.durationSec.toFixed(2)}s, ${options.width}x${options.height}, hasAudio=${options.hasAudio}.\nEditing instruction: "${options.instruction}"`,
      },
    ],
  });

  const parsed = JSON.parse(res.text);
  // Clamp safely to actual video bounds
  const dur = Math.max(1, options.durationSec);
  const startSec = Math.max(0, Math.min(Number(parsed.settings?.startSec || 0), dur - 0.5));
  const endSec = Math.max(startSec + 0.5, Math.min(Number(parsed.settings?.endSec || dur), dur));
  parsed.settings.startSec = Number(startSec.toFixed(2));
  parsed.settings.endSec = Number(endSec.toFixed(2));
  parsed.settings.speed = Math.max(0.5, Math.min(3.0, Number(parsed.settings?.speed || 1)));
  parsed.settings.brightness = Math.max(-0.4, Math.min(0.4, Number(parsed.settings?.brightness || 0)));
  parsed.settings.contrast = Math.max(0.6, Math.min(1.8, Number(parsed.settings?.contrast || 1)));
  parsed.settings.saturation = Math.max(0, Math.min(2.2, Number(parsed.settings?.saturation || 1)));
  return parsed;
}
