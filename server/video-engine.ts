import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { OUTPUTS_DIR, sanitizeId } from './config.js';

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

export type VideoAspectPreset = 'original' | '9:16' | '16:9' | '1:1' | '4:5';
export type VideoFilterPreset = 'none' | 'cinematic' | 'teal_orange' | 'noir' | 'vintage' | 'vivid' | 'cyber_glow';

export interface VideoEditOptions {
  startSec?: number;
  endSec?: number;
  speed?: number; // 0.5 to 4.0
  aspectRatio?: VideoAspectPreset;
  filter?: VideoFilterPreset;
  brightness?: number; // -0.5 to 0.5
  contrast?: number; // 0.5 to 2.0
  saturation?: number; // 0.0 to 2.5
  sharpen?: boolean;
  fadeInSec?: number;
  fadeOutSec?: number;
  audioEnhance?: boolean;
  noiseReduction?: boolean;
  muteOriginal?: boolean;
  addAmbientMusic?: boolean;
  musicPath?: string;
  musicVolume?: number; // 0.0 to 1.0
  subtitleText?: string; // SRT or plain lines
  subtitleLanguage?: 'en' | 'bn';
  captionBannerText?: string;
  watermarkText?: string;
  watermarkPosition?: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

export interface SubtitleCue {
  index: number;
  start: string;
  end: string;
  text: string;
}

function runProcess(
  command: string,
  args: string[],
  timeoutMs = 180_000
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${command} timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

function parseFps(rate?: string): number {
  if (!rate) return 30;
  const parts = rate.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (den > 0 && Number.isFinite(num)) return Math.round((num / den) * 100) / 100;
  }
  const n = Number(rate);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 30;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

export async function probeVideo(filePath: string): Promise<VideoProbeInfo> {
  const { stdout, stderr, code } = await runProcess('ffprobe', [
    '-v', 'quiet',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    filePath,
  ], 30_000);

  if (code !== 0) {
    throw new Error(`FFprobe failed to read video: ${stderr.slice(0, 300)}`);
  }

  const parsed = JSON.parse(stdout) as {
    format?: { duration?: string; bit_rate?: string; size?: string; format_name?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
      r_frame_rate?: string;
      avg_frame_rate?: string;
    }>;
  };

  const videoStream = parsed.streams?.find((s) => s.codec_type === 'video');
  const audioStream = parsed.streams?.find((s) => s.codec_type === 'audio');
  if (!videoStream) {
    throw new Error('Uploaded file does not contain a readable video stream.');
  }

  const width = videoStream.width || 0;
  const height = videoStream.height || 0;
  const div = width && height ? gcd(width, height) : 1;
  const stat = fs.statSync(filePath);

  return {
    duration: Number(parsed.format?.duration || 0),
    width,
    height,
    fps: parseFps(videoStream.avg_frame_rate || videoStream.r_frame_rate),
    videoCodec: videoStream.codec_name || 'unknown',
    audioCodec: audioStream?.codec_name || null,
    hasAudio: Boolean(audioStream),
    bitrate: Number(parsed.format?.bit_rate || 0),
    fileSize: Number(parsed.format?.size || stat.size),
    formatName: parsed.format?.format_name || 'mp4',
    aspectRatio: width && height ? `${width / div}:${height / div}` : 'unknown',
  };
}

export async function generateSampleVideo(outFilename: string): Promise<string> {
  const safe = sanitizeId(outFilename.replace(/\.mp4$/i, '')) || `sample-${Date.now()}`;
  const outPath = path.join(OUTPUTS_DIR, `${safe}.mp4`);

  const args = [
    '-y',
    '-f', 'lavfi',
    '-i', 'testsrc2=size=1280x720:rate=30:duration=12',
    '-f', 'lavfi',
    '-i', 'sine=frequency=220:duration=12:sample_rate=44100',
    '-filter_complex',
    '[0:v]drawbox=x=0:y=ih-120:w=iw:h=120:color=0x070710@0.72:t=fill,drawtext=text=\'VIP FAHIM AI STUDIO SAMPLE\':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=h-80[v];[1:a]volume=0.18,afade=t=in:st=0:d=1,afade=t=out:st=10.5:d=1.5[a]',
    '-map', '[v]',
    '-map', '[a]',
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    '-shortest',
    outPath,
  ];

  const res = await runProcess('ffmpeg', args, 60_000);
  if (res.code !== 0) {
    throw new Error(`Sample video generation failed: ${res.stderr.slice(-300)}`);
  }
  return outPath;
}

export async function extractFrame(filePath: string, timestampSec: number, outPath: string): Promise<string> {
  const res = await runProcess('ffmpeg', [
    '-y',
    '-ss', String(Math.max(0, timestampSec)),
    '-i', filePath,
    '-frames:v', '1',
    '-q:v', '3',
    outPath,
  ], 30_000);
  if (res.code !== 0) {
    throw new Error(`Frame extraction failed: ${res.stderr.slice(-200)}`);
  }
  return outPath;
}

export async function extractAudioForTranscription(videoPath: string, outAudioPath: string): Promise<string> {
  const res = await runProcess('ffmpeg', [
    '-y',
    '-i', videoPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-b:a', '48k',
    '-t', '180',
    outAudioPath,
  ], 60_000);
  if (res.code !== 0) {
    throw new Error(`Audio extraction failed: ${res.stderr.slice(-200)}`);
  }
  return outAudioPath;
}

export function buildSrtFromText(raw: string, totalDurationSec: number): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // If already valid SRT format, return normalized
  if (/\d{2}:\d{2}:\d{2},\d{3}\s*-->\s*\d{2}:\d{2}:\d{2},\d{3}/.test(trimmed)) {
    return trimmed;
  }
  const lines = trimmed
    .split(/[\n\r]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';

  const segDuration = Math.max(1.2, totalDurationSec / lines.length);
  const fmt = (sec: number) => {
    const clamped = Math.max(0, sec);
    const hrs = Math.floor(clamped / 3600);
    const mins = Math.floor((clamped % 3600) / 60);
    const s = Math.floor(clamped % 60);
    const ms = Math.floor((clamped - Math.floor(clamped)) * 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
  };

  return lines
    .map((line, i) => {
      const start = i * segDuration;
      const end = Math.min(totalDurationSec, (i + 1) * segDuration);
      return `${i + 1}\n${fmt(start)} --> ${fmt(end)}\n${line}\n`;
    })
    .join('\n');
}

function buildAtempoChain(speed: number): string[] {
  const clamped = Math.max(0.25, Math.min(4.0, speed));
  const filters: string[] = [];
  let rem = clamped;
  while (rem > 2.0) {
    filters.push('atempo=2.0');
    rem /= 2.0;
  }
  while (rem < 0.5) {
    filters.push('atempo=0.5');
    rem /= 0.5;
  }
  filters.push(`atempo=${rem.toFixed(3)}`);
  return filters;
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/%/g, '\\%')
    .replace(/\n/g, ' ');
}

function escapeSubtitlesPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

export async function executeVideoEdit(
  inputPath: string,
  outputPath: string,
  options: VideoEditOptions,
  probe: VideoProbeInfo,
  onProgress?: (percent: number, stage: string) => void
): Promise<{ outputPath: string; srtPath: string | null; appliedSteps: string[]; finalDuration: number }> {
  const appliedSteps: string[] = [];
  const startSec = Math.max(0, Math.min(options.startSec ?? 0, Math.max(0, probe.duration - 0.5)));
  const rawEnd = options.endSec && options.endSec > startSec
    ? Math.min(options.endSec, probe.duration)
    : probe.duration;
  const clipDuration = Math.max(0.5, rawEnd - startSec);
  const speed = Math.max(0.5, Math.min(4.0, options.speed ?? 1.0));
  const finalDuration = Math.max(0.5, clipDuration / speed);

  const args: string[] = ['-y'];

  // Trim
  if (startSec > 0.01) {
    args.push('-ss', startSec.toFixed(2));
    appliedSteps.push(`Trim start to ${startSec.toFixed(1)}s`);
  }
  args.push('-i', inputPath);

  if (clipDuration < probe.duration - 0.1) {
    appliedSteps.push(`Trim clip length to ${clipDuration.toFixed(1)}s`);
  }

  // Optional music input
  const useExternalMusic = Boolean(options.musicPath && fs.existsSync(options.musicPath));
  const useAmbientSynth = !useExternalMusic && Boolean(options.addAmbientMusic);
  let musicInputIndex = -1;

  if (useExternalMusic && options.musicPath) {
    args.push('-stream_loop', '-1', '-i', options.musicPath);
    musicInputIndex = 1;
    appliedSteps.push('Mix uploaded background music track');
  } else if (useAmbientSynth) {
    args.push(
      '-f', 'lavfi',
      '-i', `aevalsrc=0.06*sin(2*PI*110*t)+0.04*sin(2*PI*164.81*t)+0.03*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*0.25*t)):s=44100:d=${finalDuration.toFixed(2)}`
    );
    musicInputIndex = 1;
    appliedSteps.push('Add procedural ambient background soundtrack');
  }

  // Video filter chain
  const vFilters: string[] = [];

  if (Math.abs(speed - 1.0) > 0.02) {
    vFilters.push(`setpts=${(1 / speed).toFixed(4)}*PTS`);
    appliedSteps.push(speed < 1 ? `Slow motion ${speed}x` : `Speed up ${speed}x`);
  }

  // Aspect ratio resize/crop (even dimensions for libx264)
  if (options.aspectRatio && options.aspectRatio !== 'original') {
    const dims: Record<string, [number, number]> = {
      '9:16': [720, 1280],
      '16:9': [1280, 720],
      '1:1': [1080, 1080],
      '4:5': [864, 1080],
    };
    const [tw, th] = dims[options.aspectRatio] || [1280, 720];
    vFilters.push(`scale=${tw}:${th}:force_original_aspect_ratio=increase,crop=${tw}:${th},setsar=1`);
    appliedSteps.push(`Reframe to ${options.aspectRatio} (${tw}x${th})`);
  } else {
    // Ensure even dimensions
    vFilters.push('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  // Filter presets
  switch (options.filter) {
    case 'cinematic':
      vFilters.push('eq=contrast=1.14:brightness=-0.03:saturation=1.12,curves=master=\'0/0 0.2/0.16 0.5/0.52 0.85/0.9 1/1\',vignette=angle=PI/5');
      appliedSteps.push('Apply Cinematic Film Grade & subtle vignette');
      break;
    case 'teal_orange':
      vFilters.push('colorbalance=rs=.08:gs=-.02:bs=-.1:rm=.04:bm=-.04:rh=-.06:gh=.02:bh=.12,eq=contrast=1.15:saturation=1.2');
      appliedSteps.push('Apply Teal & Orange Hollywood LUT');
      break;
    case 'noir':
      vFilters.push('hue=s=0,eq=contrast=1.3:brightness=-0.04,vignette=angle=PI/4');
      appliedSteps.push('Apply High-Contrast Noir Monochrome');
      break;
    case 'vintage':
      vFilters.push('colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131,eq=contrast=1.06:brightness=0.02,vignette=angle=PI/5');
      appliedSteps.push('Apply Vintage Film tone');
      break;
    case 'vivid':
      vFilters.push('eq=contrast=1.12:saturation=1.42:brightness=0.03');
      appliedSteps.push('Apply Vivid Viral Social boost');
      break;
    case 'cyber_glow':
      vFilters.push('colorbalance=rs=0.06:gs=-0.06:bs=0.14:rh=0.1:bh=0.16,eq=contrast=1.18:saturation=1.32');
      appliedSteps.push('Apply Neon Purple/Blue Cyber Grade');
      break;
    default:
      break;
  }

  // Manual color corrections
  const brightness = options.brightness ?? 0;
  const contrast = options.contrast ?? 1;
  const saturation = options.saturation ?? 1;
  if (Math.abs(brightness) > 0.01 || Math.abs(contrast - 1) > 0.01 || Math.abs(saturation - 1) > 0.01) {
    vFilters.push(`eq=brightness=${brightness.toFixed(2)}:contrast=${contrast.toFixed(2)}:saturation=${saturation.toFixed(2)}`);
    appliedSteps.push('Adjust brightness, contrast & saturation');
  }

  if (options.sharpen) {
    vFilters.push('unsharp=5:5:0.8:5:5:0.0');
    appliedSteps.push('Apply crispness sharpening');
  }

  // Fade transitions
  const fadeIn = Math.max(0, Math.min(3, options.fadeInSec ?? 0));
  const fadeOut = Math.max(0, Math.min(3, options.fadeOutSec ?? 0));
  if (fadeIn > 0.05) {
    vFilters.push(`fade=t=in:st=0:d=${fadeIn.toFixed(2)}`);
    appliedSteps.push(`Fade in transition (${fadeIn.toFixed(1)}s)`);
  }
  if (fadeOut > 0.05 && finalDuration > fadeOut + 0.3) {
    vFilters.push(`fade=t=out:st=${(finalDuration - fadeOut).toFixed(2)}:d=${fadeOut.toFixed(2)}`);
    appliedSteps.push(`Fade out transition (${fadeOut.toFixed(1)}s)`);
  }

  // Top caption banner if requested
  if (options.captionBannerText && options.captionBannerText.trim()) {
    const fontName = options.subtitleLanguage === 'bn' ? 'Noto Sans Bengali' : 'DejaVu Sans';
    const banner = escapeDrawtext(options.captionBannerText.trim().slice(0, 90));
    vFilters.push(
      `drawtext=font='${fontName}':text='${banner}':fontcolor=white:fontsize=32:box=1:boxcolor=0x070710@0.72:boxborderw=14:x=(w-text_w)/2:y=56`
    );
    appliedSteps.push('Overlay animated-style header caption');
  }

  // Corner brand watermark if requested
  if (options.watermarkText && options.watermarkText.trim()) {
    const wm = escapeDrawtext(options.watermarkText.trim().slice(0, 48));
    const posCoords: Record<string, string> = {
      'top-left': 'x=24:y=24',
      'top-right': 'x=w-tw-24:y=24',
      'bottom-left': 'x=24:y=h-th-24',
      'bottom-right': 'x=w-tw-24:y=h-th-24',
    };
    const xy = posCoords[options.watermarkPosition || 'bottom-right'] || posCoords['bottom-right'];
    const wmFont = /[\u0980-\u09FF]/.test(options.watermarkText) ? 'Noto Sans Bengali' : 'DejaVu Sans';
    vFilters.push(
      `drawtext=font='${wmFont}':text='${wm}':fontcolor=white@0.82:fontsize=20:box=1:boxcolor=0x070710@0.48:boxborderw=8:${xy}`
    );
    appliedSteps.push(`Add brand watermark (${options.watermarkPosition || 'bottom-right'})`);
  }

  // Subtitle burn-in via SRT file
  let srtPath: string | null = null;
  if (options.subtitleText && options.subtitleText.trim()) {
    const srtContent = buildSrtFromText(options.subtitleText, finalDuration);
    if (srtContent) {
      srtPath = outputPath.replace(/\.mp4$/i, '.srt');
      fs.writeFileSync(srtPath, srtContent, 'utf-8');
      const fontName = options.subtitleLanguage === 'bn' ? 'Noto Sans Bengali' : 'DejaVu Sans';
      const escaped = escapeSubtitlesPath(srtPath);
      vFilters.push(
        `subtitles='${escaped}':force_style='FontName=${fontName},FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=3,BackColour=&H80070710,Outline=1,MarginV=36'`
      );
      appliedSteps.push(
        options.subtitleLanguage === 'bn'
          ? 'Burn Bengali Unicode subtitles & export .srt'
          : 'Burn English subtitles & export .srt'
      );
    }
  }

  // Audio filter chain
  const filterComplexParts: string[] = [`[0:v]${vFilters.join(',')}[vout]`];
  let hasAudioOut = false;
  const musicVol = Math.max(0.05, Math.min(1, options.musicVolume ?? 0.25));

  if (probe.hasAudio && !options.muteOriginal) {
    const aFilters: string[] = [];
    if (Math.abs(speed - 1.0) > 0.02) {
      aFilters.push(...buildAtempoChain(speed));
    }
    if (options.noiseReduction) {
      aFilters.push('highpass=f=80', 'lowpass=f=12000', 'afftdn=nf=-25');
      appliedSteps.push('Apply FFmpeg audio noise reduction');
    }
    if (options.audioEnhance) {
      aFilters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
      appliedSteps.push('Enhance & normalize loudness (-16 LUFS)');
    }
    if (fadeIn > 0.05) aFilters.push(`afade=t=in:st=0:d=${fadeIn.toFixed(2)}`);
    if (fadeOut > 0.05 && finalDuration > fadeOut + 0.3) {
      aFilters.push(`afade=t=out:st=${(finalDuration - fadeOut).toFixed(2)}:d=${fadeOut.toFixed(2)}`);
    }
    const baseChain = aFilters.length ? aFilters.join(',') : 'anull';

    if (musicInputIndex > 0) {
      filterComplexParts.push(`[0:a]${baseChain}[aorig]`);
      filterComplexParts.push(`[${musicInputIndex}:a]volume=${musicVol.toFixed(2)},atrim=0:${finalDuration.toFixed(2)},asetpts=PTS-STARTPTS[amusic]`);
      filterComplexParts.push('[aorig][amusic]amix=inputs=2:duration=first:dropout_transition=2[aout]');
    } else {
      filterComplexParts.push(`[0:a]${baseChain}[aout]`);
    }
    hasAudioOut = true;
  } else if (musicInputIndex > 0) {
    filterComplexParts.push(
      `[${musicInputIndex}:a]volume=${musicVol.toFixed(2)},atrim=0:${finalDuration.toFixed(2)},asetpts=PTS-STARTPTS[aout]`
    );
    hasAudioOut = true;
    if (options.muteOriginal) appliedSteps.push('Mute original audio track');
  }

  args.push('-t', finalDuration.toFixed(2));
  args.push('-filter_complex', filterComplexParts.join(';'));
  args.push('-map', '[vout]');
  if (hasAudioOut) {
    args.push('-map', '[aout]', '-c:a', 'aac', '-b:a', '160k');
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    '-nostats',
    outputPath
  );

  onProgress?.(4, 'Initializing FFmpeg render pipeline');

  await new Promise<void>((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrTail = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('FFmpeg render timed out (limit: 3 minutes).'));
    }, 180_000);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      const match = text.match(/out_time_us=(\d+)/);
      if (match) {
        const currentSec = Number(match[1]) / 1_000_000;
        const pct = Math.min(98, Math.max(5, Math.round((currentSec / finalDuration) * 100)));
        onProgress?.(pct, 'Encoding MP4 frames');
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-1500);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        onProgress?.(100, 'Export complete');
        resolve();
      } else {
        reject(new Error(`FFmpeg render failed (exit ${code}): ${stderrTail.slice(-400)}`));
      }
    });
  });

  return { outputPath, srtPath, appliedSteps, finalDuration };
}

export async function mergeVideos(
  inputPaths: string[],
  outputPath: string,
  onProgress?: (percent: number, stage: string) => void
): Promise<string> {
  if (inputPaths.length < 2) {
    throw new Error('Provide at least two videos to merge.');
  }

  onProgress?.(10, 'Normalizing clips for seamless merge');
  const args: string[] = ['-y'];
  for (const p of inputPaths) {
    args.push('-i', p);
  }

  const filterParts: string[] = [];
  let concatInputs = '';
  for (let i = 0; i < inputPaths.length; i++) {
    filterParts.push(
      `[${i}:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30,setsar=1,format=yuv420p[v${i}]`
    );
    concatInputs += `[v${i}]`;
  }
  filterParts.push(`${concatInputs}concat=n=${inputPaths.length}:v=1:a=0[vout]`);

  args.push(
    '-filter_complex', filterParts.join(';'),
    '-map', '[vout]',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-movflags', '+faststart',
    outputPath
  );

  const res = await runProcess('ffmpeg', args, 180_000);
  if (res.code !== 0) {
    throw new Error(`Merge failed: ${res.stderr.slice(-400)}`);
  }
  onProgress?.(100, 'Merge complete');
  return outputPath;
}

export async function synthesizeAudioTone(
  outPath: string,
  options: { style: 'ambient' | 'lofi' | 'synthwave' | 'cinematic'; durationSec: number }
): Promise<string> {
  const dur = Math.max(3, Math.min(45, options.durationSec || 10));
  const exprMap: Record<string, string> = {
    ambient:
      '0.16*sin(2*PI*110*t)+0.12*sin(2*PI*164.81*t)+0.09*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*0.2*t))',
    lofi:
      '0.15*sin(2*PI*130.81*t)+0.1*sin(2*PI*196*t)+0.08*sin(2*PI*246.94*t)*(0.6+0.4*sin(2*PI*1.2*t))',
    synthwave:
      '0.16*sin(2*PI*82.41*t)*(0.5+0.5*sin(2*PI*2*t))+0.1*sin(2*PI*164.81*t)+0.07*sin(2*PI*329.63*t)*sin(2*PI*0.5*t)',
    cinematic:
      '0.18*sin(2*PI*65.41*t)+0.14*sin(2*PI*98*t)+0.1*sin(2*PI*130.81*t)*(0.3+0.7*min(1,t/4))',
  };
  const expr = exprMap[options.style] || exprMap.ambient;

  const res = await runProcess('ffmpeg', [
    '-y',
    '-f', 'lavfi',
    '-i', `aevalsrc=${expr}:s=44100:d=${dur}`,
    '-af', `afade=t=in:st=0:d=1,afade=t=out:st=${Math.max(0.5, dur - 1.5)}:d=1.5,loudnorm=I=-16:TP=-1.5:LRA=11`,
    '-c:a', 'libmp3lame',
    '-b:a', '192k',
    outPath,
  ], 45_000);

  if (res.code !== 0) {
    throw new Error(`Audio synthesis failed: ${res.stderr.slice(-300)}`);
  }
  return outPath;
}
