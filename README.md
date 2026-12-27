# 〆VIP FAHIM〆 AI STUDIO

Full-stack AI Studio built with **React 19, TypeScript, Tailwind CSS v4, Three.js, Framer Motion, Express, FFmpeg/FFprobe, Sharp, Google Gemini (`@google/genai`), and OpenAI REST adapter**.

## Key Capabilities

- **3D Animated AI Orb & Command Hub**: Interactive Three.js composite orb with custom GLSL Fresnel plasma core, metallic gyroscope rings, particle halo, and natural-language English/Bengali Task Execution Router.
- **Real AI Video Editing Studio (`FFmpeg` + `FFprobe`)**:
  - Upload MP4/MOV/WebM/MKV (or generate a real 12s FFmpeg sample clip).
  - Natural-language AI Director (English & Bengali) that creates and executes FFmpeg filtergraphs.
  - Trim, speed/slow-motion, aspect-ratio reframing (`9:16` Shorts/Reels, `16:9` YouTube, `1:1`, `4:5`), cinematic color grades, fade transitions, audio noise reduction, loudness normalization, background music mixing (upload or procedural synth), Bengali/English subtitle burn-in (`Noto Sans Bengali`), and multi-clip merging.
  - Live real-time progress streamed via SSE (`out_time_us`).
- **Real AI Image Studio (`Sharp` + Gemini Vision/Image)**:
  - Resize, crop, brightness/saturation/hue/blur/sharpen/grayscale, 2× Lanczos3 upscale, PNG/JPEG/WebP export.
  - Instant transparent PNG background removal & color replacement.
  - 1280×720 YouTube Thumbnail composer.
  - Gemini Vision analysis, AI image generation (`gemini-3.1-flash-lite-image`), and AI image editing.
- **AI Coding & App Builder Studio**:
  - Generates multi-file Website, React, Next.js, Python, FastAPI, and Android starter projects.
  - Syntax highlighting, live editing, sandboxed `<iframe srcDoc>` preview, and one-click `.zip` export (`JSZip`).
- **AI Voice Assistant**:
  - Reactive 3D Orb & real-time Web Audio microphone waveform.
  - Bengali (`bn-BD`) and English (`en-US`) audio recording transcribed by `gemini-3.5-transcribe`.
  - Spoken replies via `gemini-3.8-flash-lite-tts` WAV synthesis (with browser speech fallback if unavailable).
- **20 Integrated AI Tools** + **ChatGPT-style streaming chat** with history, search, rename, delete, copy, regenerate, stop, multimodal attachments, and grounded web search citations.

## Environment Variables

Configure these securely in your host (**Settings > Secrets** or Railway Variables):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for Gemini) | Enables Gemini chat, multimodal analysis, web research, task routing, TTS, transcription, image gen & music |
| `OPENAI_API_KEY` | Optional | Enables OpenAI provider models (`gpt-4o-mini`, `gpt-4o`, `o3-mini`) |
| `DEFAULT_AI_PROVIDER` | Optional | `gemini` (default) or `openai` |
| `PORT` | Optional | Server port (defaults to `3000`) |
| `MAX_UPLOAD_MB` | Optional | Max file upload size in MB (defaults to `100`) |

> **Note on Paid-Tier Models:** Models such as `gemini-4-neon`, `gemini-4-carbon`, `gemini-3.1-flash-lite-image`, `gemini-nano-banana-3`, and `lyria-3-clip-preview` require a billing-enabled Gemini API key. Standard FFmpeg video editing, Sharp image editing, background cutouts, thumbnails, and procedural MP3 synthesis work immediately without external billing.

## Local Development

```bash
npm install
cp .env.example .env
# Add GEMINI_API_KEY (and optional OPENAI_API_KEY) to .env
npm run dev
```

Open `http://localhost:3000`.

## Railway Deployment

1. Push this repository to GitHub.
2. Create a new project on [Railway](https://railway.app) and connect the repo.
3. Railway automatically detects `Dockerfile` + `railway.json` (which installs Node 22, FFmpeg, FFprobe, and `fonts-noto-core` for Bengali subtitles).
4. Set `GEMINI_API_KEY` (and optional `OPENAI_API_KEY`) in Railway **Variables**.
5. Deploy — healthcheck runs automatically at `/api/status`.
