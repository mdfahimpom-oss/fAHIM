import sharp from 'sharp';
import path from 'node:path';
import { OUTPUTS_DIR, sanitizeId } from './config.js';

export interface ImageEditOptions {
  width?: number;
  height?: number;
  fit?: 'cover' | 'contain' | 'inside' | 'fill';
  upscale?: boolean;
  brightness?: number; // 0.5 to 1.8
  saturation?: number; // 0.0 to 2.5
  hue?: number; // -180 to 180
  sharpen?: boolean;
  blur?: number; // 0 to 12
  grayscale?: boolean;
  removeBackground?: boolean;
  bgTolerance?: number; // 10 to 110
  bgReplaceColor?: string; // hex e.g. #070710
  format?: 'png' | 'jpeg' | 'webp';
  quality?: number;
}

export interface ThumbnailOptions {
  headline: string;
  subtitle?: string;
  badgeText?: string;
  accentColor?: string;
  bgColor?: string;
  baseImagePath?: string;
}

export async function inspectImage(filePath: string) {
  const meta = await sharp(filePath).metadata();
  return {
    width: meta.width ?? 0,
    height: meta.height ?? 0,
    format: meta.format ?? 'unknown',
    channels: meta.channels ?? 0,
    hasAlpha: Boolean(meta.hasAlpha),
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function hexToRgb(hex: string): [number, number, number] {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return [7, 7, 16];
  return [
    parseInt(cleaned.slice(0, 2), 16) || 0,
    parseInt(cleaned.slice(2, 4), 16) || 0,
    parseInt(cleaned.slice(4, 6), 16) || 0,
  ];
}

/**
 * Real corner-sampled background removal (transparent PNG cutout) using Sharp raw RGBA buffer.
 */
async function removeSolidBackground(
  buffer: Buffer,
  tolerance: number,
  replaceColorHex?: string
): Promise<Buffer> {
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height, channels } = info;
  const sampleCoords = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
    [Math.floor(width / 2), 0],
    [Math.floor(width / 2), height - 1],
  ];

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  for (const [x, y] of sampleCoords) {
    const idx = (y * width + x) * channels;
    rSum += data[idx];
    gSum += data[idx + 1];
    bSum += data[idx + 2];
  }
  const refR = rSum / sampleCoords.length;
  const refG = gSum / sampleCoords.length;
  const refB = bSum / sampleCoords.length;

  const repl = replaceColorHex ? hexToRgb(replaceColorHex) : null;
  const tol = Math.max(12, Math.min(130, tolerance));
  const softEdge = tol * 0.35;

  for (let i = 0; i < data.length; i += channels) {
    const dr = data[i] - refR;
    const dg = data[i + 1] - refG;
    const db = data[i + 2] - refB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist <= tol) {
      if (repl) {
        data[i] = repl[0];
        data[i + 1] = repl[1];
        data[i + 2] = repl[2];
        data[i + 3] = 255;
      } else {
        data[i + 3] = 0;
      }
    } else if (dist < tol + softEdge) {
      const alphaFactor = (dist - tol) / softEdge;
      if (repl) {
        data[i] = Math.round(repl[0] * (1 - alphaFactor) + data[i] * alphaFactor);
        data[i + 1] = Math.round(repl[1] * (1 - alphaFactor) + data[i + 1] * alphaFactor);
        data[i + 2] = Math.round(repl[2] * (1 - alphaFactor) + data[i + 2] * alphaFactor);
      } else {
        data[i + 3] = Math.round(data[i + 3] * alphaFactor);
      }
    }
  }

  return sharp(data, { raw: { width, height, channels } }).png().toBuffer();
}

export async function processImageEdit(
  inputPath: string,
  options: ImageEditOptions
): Promise<{ outPath: string; format: string; width: number; height: number; appliedSteps: string[] }> {
  const appliedSteps: string[] = [];
  let pipeline = sharp(inputPath).rotate();
  const baseMeta = await pipeline.metadata();

  if (options.upscale && baseMeta.width && baseMeta.height) {
    const tw = Math.min(3840, Math.round(baseMeta.width * 2));
    const th = Math.min(3840, Math.round(baseMeta.height * 2));
    pipeline = pipeline.resize(tw, th, { kernel: sharp.kernel.lanczos3 });
    appliedSteps.push(`Upscale 2x (${tw}×${th} Lanczos3)`);
  } else if (options.width || options.height) {
    pipeline = pipeline.resize(options.width || undefined, options.height || undefined, {
      fit: options.fit || 'cover',
    });
    appliedSteps.push(`Resize to ${options.width || 'auto'}×${options.height || 'auto'} (${options.fit || 'cover'})`);
  }

  const brightness = options.brightness ?? 1;
  const saturation = options.saturation ?? 1;
  const hue = options.hue ?? 0;
  if (Math.abs(brightness - 1) > 0.01 || Math.abs(saturation - 1) > 0.01 || Math.abs(hue) > 1) {
    pipeline = pipeline.modulate({ brightness, saturation, hue });
    appliedSteps.push('Color & exposure correction');
  }

  if (options.grayscale) {
    pipeline = pipeline.grayscale();
    appliedSteps.push('Apply monochrome filter');
  }

  if (options.sharpen) {
    pipeline = pipeline.sharpen();
    appliedSteps.push('Enhance edge sharpness');
  }

  if (options.blur && options.blur > 0.3) {
    pipeline = pipeline.blur(Math.min(12, Math.max(0.3, options.blur)));
    appliedSteps.push(`Apply blur (${options.blur.toFixed(1)})`);
  }

  let buffer: Buffer = await pipeline.png().toBuffer();

  if (options.removeBackground) {
    buffer = await removeSolidBackground(buffer, options.bgTolerance ?? 42, options.bgReplaceColor);
    appliedSteps.push(
      options.bgReplaceColor
        ? `Remove & replace background (${options.bgReplaceColor})`
        : 'Remove background to transparent PNG'
    );
  } else if (options.bgReplaceColor) {
    const rgb = hexToRgb(options.bgReplaceColor);
    buffer = await sharp(buffer)
      .flatten({ background: { r: rgb[0], g: rgb[1], b: rgb[2] } })
      .png()
      .toBuffer();
    appliedSteps.push(`Fill alpha backdrop (${options.bgReplaceColor})`);
  }

  const outFormat = options.removeBackground && !options.bgReplaceColor
    ? 'png'
    : (options.format || 'png');

  const safeId = sanitizeId(`img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const outPath = path.join(OUTPUTS_DIR, `${safeId}.${outFormat}`);

  let finalPipe = sharp(buffer);
  const quality = Math.max(50, Math.min(100, options.quality ?? 90));
  if (outFormat === 'jpeg') {
    finalPipe = finalPipe.jpeg({ quality, mozjpeg: true });
  } else if (outFormat === 'webp') {
    finalPipe = finalPipe.webp({ quality });
  } else {
    finalPipe = finalPipe.png({ compressionLevel: 7 });
  }

  const info = await finalPipe.toFile(outPath);
  appliedSteps.push(`Export as ${outFormat.toUpperCase()}`);

  return {
    outPath,
    format: outFormat,
    width: info.width,
    height: info.height,
    appliedSteps,
  };
}

export async function createThumbnailComposite(options: ThumbnailOptions): Promise<string> {
  const width = 1280;
  const height = 720;
  const accent = /^#[0-9a-fA-F]{6}$/.test(options.accentColor || '') ? options.accentColor! : '#8B5CF6';
  const bg = /^#[0-9a-fA-F]{6}$/.test(options.bgColor || '') ? options.bgColor! : '#070710';
  const headline = escapeXml((options.headline || 'ULTIMATE AI STUDIO').slice(0, 64));
  const subtitle = escapeXml((options.subtitle || 'CREATE · EDIT · BUILD · LAUNCH').slice(0, 90));
  const badge = escapeXml((options.badgeText || '').slice(0, 28));

  // Word-wrap headline onto 2 lines max
  const words = headline.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((line1 + ' ' + w).trim().length <= 20) {
      line1 = (line1 + ' ' + w).trim();
    } else {
      line2 = (line2 + ' ' + w).trim();
    }
  }

  const overlaySvg = `
    <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="scrim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg}" stop-opacity="0.88" />
          <stop offset="55%" stop-color="${bg}" stop-opacity="0.48" />
          <stop offset="100%" stop-color="#2563EB" stop-opacity="0.34" />
        </linearGradient>
        <radialGradient id="glow" cx="80%" cy="22%" r="48%">
          <stop offset="0%" stop-color="${accent}" stop-opacity="0.65" />
          <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#scrim)" />
      <rect width="${width}" height="${height}" fill="url(#glow)" />
      <rect x="28" y="28" width="${width - 56}" height="${height - 56}" rx="28" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2" />
      ${badge ? `
        <rect x="76" y="138" width="${Math.max(150, badge.length * 16 + 44)}" height="48" rx="24" fill="${accent}" />
        <text x="98" y="170" fill="#FFFFFF" font-family="DejaVu Sans, Noto Sans Bengali, sans-serif" font-size="22" font-weight="700" letter-spacing="1.5">${badge}</text>
      ` : ''}
      <text x="76" y="${line2 ? '315' : '355'}" fill="#FFFFFF" font-family="DejaVu Sans, Noto Sans Bengali, sans-serif" font-size="88" font-weight="800">${line1}</text>
      ${line2 ? `<text x="76" y="420" fill="${accent}" font-family="DejaVu Sans, Noto Sans Bengali, sans-serif" font-size="88" font-weight="800">${line2}</text>` : ''}
      <text x="76" y="${line2 ? '498' : '438'}" fill="rgba(255,255,255,0.85)" font-family="DejaVu Sans, Noto Sans Bengali, sans-serif" font-size="32" font-weight="500">${subtitle}</text>
      <rect x="76" y="${height - 102}" width="180" height="6" rx="3" fill="${accent}" />
      <text x="76" y="${height - 62}" fill="rgba(255,255,255,0.68)" font-family="DejaVu Sans, sans-serif" font-size="22" font-weight="600">VIP FAHIM AI STUDIO</text>
    </svg>
  `;

  const outPath = path.join(OUTPUTS_DIR, `thumb-${Date.now()}.png`);

  if (options.baseImagePath) {
    await sharp(options.baseImagePath)
      .resize(width, height, { fit: 'cover' })
      .composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }])
      .png()
      .toFile(outPath);
  } else {
    const baseSvg = `
      <svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bg}" />
            <stop offset="50%" stop-color="#13102b" />
            <stop offset="100%" stop-color="#0b1838" />
          </linearGradient>
        </defs>
        <rect width="${width}" height="${height}" fill="url(#bgGrad)" />
        <circle cx="1030" cy="360" r="240" fill="${accent}" opacity="0.24" />
        <circle cx="960" cy="400" r="145" fill="#2563EB" opacity="0.28" />
      </svg>
    `;
    await sharp(Buffer.from(baseSvg))
      .composite([{ input: Buffer.from(overlaySvg), top: 0, left: 0 }])
      .png()
      .toFile(outPath);
  }

  return outPath;
}

export async function generateSampleCanvasImage(): Promise<string> {
  const outPath = path.join(OUTPUTS_DIR, `sample-img-${Date.now()}.png`);
  const svg = `
    <svg width="1024" height="768" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="768" fill="#0f172a" />
      <circle cx="512" cy="384" r="210" fill="#8B5CF6" />
      <circle cx="512" cy="384" r="145" fill="#2563EB" />
      <polygon points="512,245 615,435 409,435" fill="#FFFFFF" opacity="0.92" />
      <text x="512" y="665" text-anchor="middle" fill="#cbd5e1" font-family="DejaVu Sans, sans-serif" font-size="30" font-weight="600">VIP FAHIM TEST SUBJECT</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
  return outPath;
}
