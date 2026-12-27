export type AIProviderId = 'gemini' | 'openai';

export type StudioView =
  | 'hub'
  | 'chat'
  | 'video'
  | 'image-editor'
  | 'image-generator'
  | 'voice'
  | 'music'
  | 'coding'
  | 'website-builder'
  | 'app-builder'
  | 'pdf'
  | 'translator'
  | 'writing'
  | 'math'
  | 'document'
  | 'presentation'
  | 'thumbnail'
  | 'bg-remover'
  | 'summarizer'
  | 'research'
  | 'file-analyzer'
  | 'creations'
  | 'settings';

export interface ModelOption {
  id: string;
  label: string;
  provider: AIProviderId;
  tier: 'standard' | 'billing-required';
  capabilities: string[];
}

export interface ServerStatus {
  name: string;
  maxUploadMb: number;
  providers: {
    gemini: { configured: boolean };
    openai: { configured: boolean };
  };
  defaultProvider: AIProviderId;
  capabilities: {
    ffmpeg: boolean;
    ffprobe: boolean;
    ffmpegVersion: string;
    sharp: boolean;
    searchGrounding: boolean;
    tts: boolean;
    transcription: boolean;
    imageGen: boolean;
    musicSynth: boolean;
  };
  models: ModelOption[];
}

export interface ChatAttachment {
  id: string;
  type: 'image' | 'audio' | 'video' | 'document';
  mimeType: string;
  name: string;
  data: string; // base64
  size: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  attachments?: Array<Pick<ChatAttachment, 'id' | 'type' | 'name' | 'mimeType' | 'size'>>;
  sources?: Array<{ url: string; title?: string }>;
  model?: string;
}

export interface ChatThread {
  id: string;
  title: string;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface VideoProbeInfo {
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string | null;
  hasAudio: boolean;
  bitrate: number;
  fileSize: number;
  formatName: string;
  aspectRatio: string;
}

export interface UploadedVideoAsset {
  filename: string;
  originalName: string;
  sourceDir?: 'uploads' | 'outputs';
  videoUrl: string;
  thumbnailUrl?: string | null;
  probe: VideoProbeInfo;
}

export interface GeneratedCodeFile {
  path: string;
  language: string;
  content: string;
}

export interface GeneratedProject {
  projectName: string;
  summary: string;
  previewHtml: string;
  files: GeneratedCodeFile[];
  model?: string;
}

export interface StudioToolMeta {
  id: StudioView;
  name: string;
  shortDesc: string;
  group: 'core' | 'media' | 'code' | 'docs';
}

export const ALL_20_TOOLS: StudioToolMeta[] = [
  { id: 'chat', name: 'AI Chat', shortDesc: 'Streaming Gemini & OpenAI chat', group: 'core' },
  { id: 'video', name: 'AI Video Editor', shortDesc: 'Real FFmpeg edit, grade & Shorts', group: 'media' },
  { id: 'image-editor', name: 'AI Image Editor', shortDesc: 'Crop, color, upscale & analyze', group: 'media' },
  { id: 'image-generator', name: 'AI Image Generator', shortDesc: 'Text-to-image studio', group: 'media' },
  { id: 'voice', name: 'AI Voice Assistant', shortDesc: 'Bengali & English voice loop', group: 'core' },
  { id: 'music', name: 'AI Music & Audio', shortDesc: 'Synth tracks & Lyria music', group: 'media' },
  { id: 'coding', name: 'AI Code Generator', shortDesc: 'Full-stack code & debugging', group: 'code' },
  { id: 'website-builder', name: 'AI Website Builder', shortDesc: 'Multi-file web app & ZIP', group: 'code' },
  { id: 'app-builder', name: 'AI App Builder', shortDesc: 'React, Next.js & Android apps', group: 'code' },
  { id: 'pdf', name: 'AI PDF Analyzer', shortDesc: 'Upload PDF for deep Q&A', group: 'docs' },
  { id: 'translator', name: 'AI Translator', shortDesc: 'Bengali, English & 20+ languages', group: 'docs' },
  { id: 'writing', name: 'AI Writing Assistant', shortDesc: 'Scripts, emails, essays & copy', group: 'docs' },
  { id: 'math', name: 'AI Math Solver', shortDesc: 'Step-by-step equation solver', group: 'core' },
  { id: 'document', name: 'AI Document Generator', shortDesc: 'Reports, proposals & SOPs', group: 'docs' },
  { id: 'presentation', name: 'AI Presentation Maker', shortDesc: 'Interactive slide decks', group: 'docs' },
  { id: 'thumbnail', name: 'AI Thumbnail Maker', shortDesc: '1280×720 YouTube composer', group: 'media' },
  { id: 'bg-remover', name: 'AI Background Remover', shortDesc: 'Transparent PNG cutout', group: 'media' },
  { id: 'summarizer', name: 'AI Summarizer', shortDesc: 'Distill notes, text & links', group: 'docs' },
  { id: 'research', name: 'AI Web Research', shortDesc: 'Live grounded web citations', group: 'core' },
  { id: 'file-analyzer', name: 'AI File Analyzer', shortDesc: 'Inspect CSV, JSON, code & media', group: 'docs' },
];

export type OrbMode = 'idle' | 'listening' | 'thinking' | 'speaking' | 'processing';
