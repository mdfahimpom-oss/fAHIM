import { GoogleGenAI } from '@google/genai';

export type AIProviderId = 'gemini' | 'openai';

export interface ChatTurnMessage {
  role: 'user' | 'assistant';
  text: string;
  attachments?: Array<{
    type: 'image' | 'audio' | 'video' | 'document';
    mimeType: string;
    data: string; // base64
    name?: string;
  }>;
}

export interface TextGenRequest {
  provider: AIProviderId;
  model?: string;
  systemInstruction?: string;
  messages: ChatTurnMessage[];
  enableSearch?: boolean;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  jsonSchema?: Record<string, unknown>;
}

export interface TextGenResponse {
  text: string;
  provider: AIProviderId;
  model: string;
  sources: Array<{ url: string; title?: string }>;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: AIProviderId;
  tier: 'standard' | 'billing-required';
  capabilities: string[];
}

export const AVAILABLE_MODELS: ModelOption[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (Fast & Multimodal)',
    provider: 'gemini',
    tier: 'standard',
    capabilities: ['chat', 'vision', 'video', 'pdf', 'search', 'code'],
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite (Ultra Fast)',
    provider: 'gemini',
    tier: 'standard',
    capabilities: ['chat', 'vision', 'fast'],
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon (Deep Coding & Math)',
    provider: 'gemini',
    tier: 'billing-required',
    capabilities: ['chat', 'coding', 'reasoning', 'search'],
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon (Maximum Reasoning)',
    provider: 'gemini',
    tier: 'billing-required',
    capabilities: ['architecture', 'debugging', 'deep-reasoning'],
  },
  {
    id: 'gpt-4o-mini',
    label: 'GPT-4o mini (OpenAI Fast)',
    provider: 'openai',
    tier: 'standard',
    capabilities: ['chat', 'vision', 'code'],
  },
  {
    id: 'gpt-4o',
    label: 'GPT-4o (OpenAI Flagship)',
    provider: 'openai',
    tier: 'standard',
    capabilities: ['chat', 'vision', 'code', 'reasoning'],
  },
  {
    id: 'o3-mini',
    label: 'o3-mini (OpenAI Reasoning)',
    provider: 'openai',
    tier: 'standard',
    capabilities: ['reasoning', 'coding', 'math'],
  },
];

// Dedicated module-scope clients (per Gemini SDK guidance)
let _geminiClient: GoogleGenAI | null = null;
let _geminiAudioClient: GoogleGenAI | null = null;
let _geminiMediaBetaClient: GoogleGenAI | null = null;

function requireGeminiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new Error('Gemini API key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.');
  }
  return key;
}

function requireOpenAIKey(): string {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    throw new Error('OpenAI API key is not configured on the server. Set OPENAI_API_KEY in Settings > Secrets to enable OpenAI models.');
  }
  return key;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = requireGeminiKey();
  if (!_geminiClient) {
    _geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _geminiClient;
}

export function getGeminiAudioClient(): GoogleGenAI {
  const apiKey = requireGeminiKey();
  if (!_geminiAudioClient) {
    _geminiAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _geminiAudioClient;
}

export function getGeminiMediaBetaClient(): GoogleGenAI {
  const apiKey = requireGeminiKey();
  if (!_geminiMediaBetaClient) {
    _geminiMediaBetaClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { timeout: 300_000, headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return _geminiMediaBetaClient;
}

function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return `${msg} — Quota reached or this model requires a billing-enabled API key in Settings > Secrets.`;
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return `${msg} — Check GEMINI_API_KEY in Settings > Secrets.`;
  }
  return msg;
}

function buildGeminiInput(messages: ChatTurnMessage[]) {
  if (messages.length === 1) {
    const msg = messages[0];
    if (!msg.attachments || msg.attachments.length === 0) {
      return msg.text;
    }
    return [
      ...msg.attachments.map((att) => ({
        type: att.type,
        mime_type: att.mimeType,
        data: att.data,
      })),
      { type: 'text' as const, text: msg.text || 'Analyze the attached file.' },
    ];
  }

  return messages.map((msg) => {
    if (msg.role === 'user') {
      const content: Array<Record<string, unknown>> = [];
      if (msg.attachments?.length) {
        for (const att of msg.attachments) {
          content.push({
            type: att.type,
            mime_type: att.mimeType,
            data: att.data,
          });
        }
      }
      if (msg.text) {
        content.push({ type: 'text', text: msg.text });
      }
      return {
        type: 'user_input' as const,
        content: content.length ? content : [{ type: 'text', text: ' ' }],
      };
    }
    return {
      type: 'model_output' as const,
      content: [{ type: 'text' as const, text: msg.text }],
    };
  });
}

function extractGeminiCitations(interaction: { steps?: Array<Record<string, unknown>> }): Array<{ url: string; title?: string }> {
  const seen = new Set<string>();
  const sources: Array<{ url: string; title?: string }> = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann.type === 'url_citation' && typeof ann.url === 'string' && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({
                url: ann.url,
                title: typeof ann.title === 'string' ? ann.title : undefined,
              });
            }
          }
        }
      }
    }
  }
  return sources;
}

export async function generateTextUnified(req: TextGenRequest): Promise<TextGenResponse> {
  if (req.provider === 'openai') {
    const apiKey = requireOpenAIKey();
    const model = req.model && req.model.startsWith('gpt') || req.model === 'o3-mini'
      ? req.model
      : 'gpt-4o-mini';

    const openAIMessages: Array<Record<string, unknown>> = [];
    if (req.systemInstruction) {
      openAIMessages.push({ role: 'system', content: req.systemInstruction });
    }
    for (const msg of req.messages) {
      if (msg.role === 'user' && msg.attachments?.some((a) => a.type === 'image')) {
        const parts: Array<Record<string, unknown>> = [{ type: 'text', text: msg.text || 'Analyze this image.' }];
        for (const att of msg.attachments) {
          if (att.type === 'image') {
            parts.push({
              type: 'image_url',
              image_url: { url: `data:${att.mimeType};base64,${att.data}` },
            });
          }
        }
        openAIMessages.push({ role: 'user', content: parts });
      } else {
        openAIMessages.push({ role: msg.role, content: msg.text });
      }
    }

    const body: Record<string, unknown> = { model, messages: openAIMessages };
    if (req.jsonSchema) {
      body.response_format = { type: 'json_object' };
    }

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    const data = (await resp.json()) as {
      error?: { message?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };

    if (!resp.ok) {
      throw new Error(data.error?.message || `OpenAI API error (${resp.status})`);
    }

    return {
      text: data.choices?.[0]?.message?.content ?? '',
      provider: 'openai',
      model,
      sources: [],
    };
  }

  // Gemini Interactions API
  const ai = getGeminiClient();
  const model = req.model && req.model.startsWith('gemini') ? req.model : 'gemini-helium';

  const params: Record<string, unknown> = {
    model,
    input: buildGeminiInput(req.messages),
    store: false,
  };

  if (req.systemInstruction) {
    params.system_instruction = req.systemInstruction;
  }

  if (req.enableSearch) {
    params.tools = [{ type: 'google_search' }];
  }

  if (req.thinkingLevel) {
    const safeLevel =
      model === 'gemini-4-neon' && req.thinkingLevel === 'minimal' ? 'low' : req.thinkingLevel;
    params.generation_config = { thinking_level: safeLevel };
  }

  if (req.jsonSchema) {
    params.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: req.jsonSchema,
    };
  }

  try {
    const interaction = await ai.interactions.create(params as unknown as Parameters<typeof ai.interactions.create>[0]);
    const typed = interaction as { output_text?: string; steps?: Array<Record<string, unknown>> };
    return {
      text: typed.output_text ?? '',
      provider: 'gemini',
      model,
      sources: extractGeminiCitations(typed),
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function streamTextUnified(
  req: TextGenRequest,
  callbacks: {
    onDelta: (text: string) => void;
    onSources?: (sources: Array<{ url: string; title?: string }>) => void;
    signal?: AbortSignal;
  }
): Promise<{ text: string; model: string; sources: Array<{ url: string; title?: string }> }> {
  if (req.provider === 'openai') {
    const apiKey = requireOpenAIKey();
    const model = req.model && (req.model.startsWith('gpt') || req.model === 'o3-mini')
      ? req.model
      : 'gpt-4o-mini';

    const openAIMessages: Array<Record<string, unknown>> = [];
    if (req.systemInstruction) {
      openAIMessages.push({ role: 'system', content: req.systemInstruction });
    }
    for (const msg of req.messages) {
      if (msg.role === 'user' && msg.attachments?.some((a) => a.type === 'image')) {
        const parts: Array<Record<string, unknown>> = [{ type: 'text', text: msg.text || 'Analyze this image.' }];
        for (const att of msg.attachments) {
          if (att.type === 'image') {
            parts.push({
              type: 'image_url',
              image_url: { url: `data:${att.mimeType};base64,${att.data}` },
            });
          }
        }
        openAIMessages.push({ role: 'user', content: parts });
      } else {
        openAIMessages.push({ role: msg.role, content: msg.text });
      }
    }

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages: openAIMessages, stream: true }),
      signal: callbacks.signal,
    });

    if (!resp.ok || !resp.body) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`OpenAI streaming failed (${resp.status}): ${errText.slice(0, 200)}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{ delta?: { content?: string } }>;
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            fullText += delta;
            callbacks.onDelta(delta);
          }
        } catch {
          // ignore malformed SSE fragment
        }
      }
    }

    return { text: fullText, model, sources: [] };
  }

  // Gemini streaming via Interactions API
  const ai = getGeminiClient();
  const model = req.model && req.model.startsWith('gemini') ? req.model : 'gemini-helium';

  const params: Record<string, unknown> = {
    model,
    input: buildGeminiInput(req.messages),
    stream: true,
    store: false,
  };
  if (req.systemInstruction) params.system_instruction = req.systemInstruction;
  if (req.enableSearch) params.tools = [{ type: 'google_search' }];
  if (req.thinkingLevel) {
    const safeLevel =
      model === 'gemini-4-neon' && req.thinkingLevel === 'minimal' ? 'low' : req.thinkingLevel;
    params.generation_config = { thinking_level: safeLevel };
  }

  try {
    const stream = await ai.interactions.create(
      params as unknown as Parameters<typeof ai.interactions.create>[0]
    );

    let fullText = '';
    const sourcesMap = new Map<string, { url: string; title?: string }>();

    for await (const event of stream as unknown as AsyncIterable<Record<string, unknown>>) {
      if (callbacks.signal?.aborted) break;
      if (event.event_type === 'step.delta') {
        const delta = event.delta as Record<string, unknown> | undefined;
        if (delta?.type === 'text' && typeof delta.text === 'string') {
          fullText += delta.text;
          callbacks.onDelta(delta.text);
        }
      } else if (event.event_type === 'interaction.completed') {
        const interaction = event.interaction as { steps?: Array<Record<string, unknown>> } | undefined;
        if (interaction) {
          for (const src of extractGeminiCitations(interaction)) {
            sourcesMap.set(src.url, src);
          }
        }
      }
    }

    const sources = Array.from(sourcesMap.values());
    if (sources.length > 0 && callbacks.onSources) {
      callbacks.onSources(sources);
    }

    return { text: fullText, model, sources };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function testProviderConnection(provider: AIProviderId): Promise<{
  ok: boolean;
  provider: AIProviderId;
  model: string;
  latencyMs: number;
  message: string;
}> {
  const start = Date.now();
  try {
    if (provider === 'openai') {
      const result = await generateTextUnified({
        provider: 'openai',
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', text: 'Reply with exactly: OK' }],
      });
      return {
        ok: true,
        provider: 'openai',
        model: result.model,
        latencyMs: Date.now() - start,
        message: 'OpenAI API responded successfully.',
      };
    }

    const result = await generateTextUnified({
      provider: 'gemini',
      model: 'gemini-helium',
      thinkingLevel: 'minimal',
      messages: [{ role: 'user', text: 'Reply with exactly: OK' }],
    });
    return {
      ok: true,
      provider: 'gemini',
      model: result.model,
      latencyMs: Date.now() - start,
      message: 'Google Gemini API responded successfully.',
    };
  } catch (err) {
    return {
      ok: false,
      provider,
      model: provider === 'openai' ? 'gpt-4o-mini' : 'gemini-helium',
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : 'Connection failed.',
    };
  }
}

export async function generateSpeechGemini(options: {
  text: string;
  voice?: string;
  language?: string;
  style?: string;
}): Promise<{ base64: string; mimeType: string; model: string }> {
  const audioAi = getGeminiAudioClient();
  const model = 'gemini-3.8-flash-lite-tts';
  const voice = options.voice || 'Kore';
  const language = options.language || 'en-US';

  try {
    const interaction = await audioAi.interactions.create({
      model,
      input: [
        {
          type: 'text',
          text: options.text,
          annotations: [
            {
              type: 'speech_metadata',
              style: options.style || 'Natural, crisp, helpful studio assistant',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language,
            voice,
          },
        ],
      },
      store: false,
    } as unknown as Parameters<typeof audioAi.interactions.create>[0]);

    const audio = (interaction as { output_audio?: { data?: string; mime_type?: string } }).output_audio;
    if (!audio?.data) {
      throw new Error('No audio returned by Gemini TTS.');
    }
    return {
      base64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
      model,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function transcribeAudioGemini(options: {
  base64: string;
  mimeType: string;
  prompt?: string;
}): Promise<{ text: string; model: string }> {
  const audioAi = getGeminiAudioClient();
  const model = 'gemini-3.5-transcribe';
  try {
    const interaction = await audioAi.interactions.create({
      model,
      input: [
        {
          type: 'audio',
          data: options.base64,
          mime_type: options.mimeType,
        },
        {
          type: 'text',
          text: options.prompt || 'Transcribe this audio accurately. Support both Bengali and English if spoken.',
        },
      ],
      store: false,
    } as unknown as Parameters<typeof audioAi.interactions.create>[0]);
    const typed = interaction as { output_text?: string };
    return { text: typed.output_text ?? '', model };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function generateImageGemini(options: {
  prompt: string;
  aspectRatio?: string;
  model?: string;
}): Promise<{ base64: string; mimeType: string; model: string }> {
  const ai = getGeminiClient();
  const model = options.model === 'gemini-nano-banana-3'
    ? 'gemini-nano-banana-3'
    : 'gemini-3.1-flash-lite-image';

  try {
    const responseFormat: Record<string, unknown> = {
      type: 'image',
      aspect_ratio: options.aspectRatio || '1:1',
    };
    if (model === 'gemini-nano-banana-3') {
      responseFormat.image_size = '1K';
    }
    const interaction = await ai.interactions.create({
      model,
      input: options.prompt,
      response_format: responseFormat,
      store: false,
    } as unknown as Parameters<typeof ai.interactions.create>[0]);

    const img = (interaction as { output_image?: { data?: string; mime_type?: string } }).output_image;
    if (!img?.data) {
      throw new Error('No image returned by Gemini image model.');
    }
    return {
      base64: img.data,
      mimeType: img.mime_type || 'image/png',
      model,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function editImageGemini(options: {
  base64: string;
  mimeType: string;
  prompt: string;
}): Promise<{ base64: string; mimeType: string; model: string }> {
  const ai = getGeminiClient();
  const model = 'gemini-3.1-flash-lite-image';
  try {
    const interaction = await ai.interactions.create({
      model,
      input: [
        { type: 'image', data: options.base64, mime_type: options.mimeType },
        { type: 'text', text: options.prompt },
      ],
      response_format: { type: 'image' },
      store: false,
    } as unknown as Parameters<typeof ai.interactions.create>[0]);

    const img = (interaction as { output_image?: { data?: string; mime_type?: string } }).output_image;
    if (!img?.data) {
      throw new Error('No edited image returned by Gemini.');
    }
    return {
      base64: img.data,
      mimeType: img.mime_type || 'image/png',
      model,
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}

export async function generateMusicGemini(options: {
  prompt: string;
  model?: 'lyria-3-clip-preview' | 'lyria-4';
}): Promise<{ buffer: Buffer; mimeType: string; model: string; lyrics: string }> {
  const mediaBetaAi = getGeminiMediaBetaClient();
  const model = options.model === 'lyria-4' ? 'lyria-4' : 'lyria-3-clip-preview';
  try {
    const interaction = await mediaBetaAi.interactions.create({
      model,
      input: options.prompt,
      store: false,
    } as unknown as Parameters<typeof mediaBetaAi.interactions.create>[0]);
    const typed = interaction as {
      output_audio?: { data?: string; mime_type?: string };
      output_text?: string;
    };
    if (!typed.output_audio?.data) {
      throw new Error('No music audio returned by Lyria.');
    }
    return {
      buffer: Buffer.from(typed.output_audio.data, 'base64'),
      mimeType: typed.output_audio.mime_type || 'audio/mpeg',
      model,
      lyrics: typed.output_text ?? '',
    };
  } catch (err) {
    throw new Error(formatGeminiError(err));
  }
}
