const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { detectImageFormat } = require('../utils/magicBytes');

const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const THUMB_SIZE = 300;
const MAX_WIDTH = 1200;
const MAX_WATERMARK_LENGTH = 30;
const DEFAULT_QUALITY = 80;
const INPUT_OPTIONS = { limitInputPixels: 50_000_000 };

class InvalidImageError extends Error {}

function normalizeQuality(value) {
  const number = Number.parseInt(value, 10);
  if (Number.isNaN(number)) return DEFAULT_QUALITY;
  return Math.min(95, Math.max(30, number));
}

function normalizeWatermark(value) {
  if (typeof value !== 'string') return '';
  const clean = value.replace(/[\u0000-\u001F\u007F￾￿]/g, ' ').trim();
  return Array.from(clean).slice(0, MAX_WATERMARK_LENGTH).join('');
}

function escapeXml(str) {
  return String(str).replace(/[&<>'"]/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&apos;',
    '"': '&quot;'
  }[ch]));
}

function createWatermarkSvg(text, imageWidth, imageHeight) {
  const width = Math.min(400, imageWidth);
  const height = Math.max(1, Math.min(Math.round((width * 48) / 400), imageHeight));
  const fontSize = Math.min(18, Math.floor(380 / (Array.from(text).length * 0.95)));

  return Buffer.from(`
    <svg width="${width}" height="${height}" viewBox="0 0 400 48" xmlns="http://www.w3.org/2000/svg">
      <rect width="400" height="48" rx="6" fill="rgba(0,0,0,0.45)" />
      <text x="200" y="26" dominant-baseline="middle" text-anchor="middle"
            font-family="Arial, sans-serif" font-size="${fontSize}" fill="rgba(255,255,255,0.9)">${escapeXml(text)}</text>
    </svg>
  `);
}

async function renderVersions(buffer, watermark, quality) {
  await sharp(buffer, INPUT_OPTIONS).metadata();

  const thumb = await sharp(buffer, INPUT_OPTIONS)
    .rotate()
    .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'cover' })
    .webp({ quality: 75 })
    .toBuffer();
  const { data, info } = await sharp(buffer, INPUT_OPTIONS)
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let pipeline = sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels }
  });

  if (watermark) {
    pipeline = pipeline.composite([
      { input: createWatermarkSvg(watermark, info.width, info.height), gravity: 'southeast' }
    ]);
  }

  const full = await pipeline.webp({ quality }).toBuffer();

  return { thumb, full, width: info.width, height: info.height };
}

function getFilePaths(id) {
  return {
    thumb: path.join(UPLOADS_DIR, `${id}-thumb.webp`),
    full: path.join(UPLOADS_DIR, `${id}-full.webp`)
  };
}

async function removeImageFiles(id) {
  const files = Object.values(getFilePaths(id));
  await Promise.all(files.map((file) => fs.rm(file, { force: true })));
}

async function processImage(buffer, options = {}) {
  const format = detectImageFormat(buffer);
  if (!format) {
    throw new InvalidImageError('Файл не является допустимым изображением (JPEG, PNG или WebP)');
  }

  let versions;
  try {
    versions = await renderVersions(
      buffer,
      normalizeWatermark(options.watermarkText),
      normalizeQuality(options.quality)
    );
  } catch (err) {
    console.warn('Не удалось обработать изображение:', err.message);
    throw new InvalidImageError('Изображение повреждено или имеет слишком большое разрешение');
  }

  // Имя файла на диске генерирует сервер, originalname не используется
  const id = crypto.randomUUID();
  const files = getFilePaths(id);

  try {
    await fs.writeFile(files.thumb, versions.thumb);
    await fs.writeFile(files.full, versions.full);
  } catch (err) {
    await removeImageFiles(id);
    throw err;
  }

  const originalSize = buffer.length;
  const processedSize = versions.full.length;

  return {
    id,
    format,
    originalSize,
    processedSize,
    savedPercent: Number(((1 - processedSize / originalSize) * 100).toFixed(1)),
    width: versions.width,
    height: versions.height,
    thumbUrl: `/uploads/${id}-thumb.webp`,
    fullUrl: `/uploads/${id}-full.webp`
  };
}

module.exports = { processImage, removeImageFiles, InvalidImageError, UPLOADS_DIR };
