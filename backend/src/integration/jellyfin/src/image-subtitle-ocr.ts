import { execFile } from 'child_process';
import { promisify } from 'util';
import { promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const execFileAsync = promisify(execFile);

// Jellyfin reports subtitle languages as ISO 639-2; Tesseract's traineddata
// uses the same 3-letter codes for the vast majority. Map the handful of
// bibliographic (/B) codes that differ from Tesseract's terminological (/T)
// names, and fall back to English when a track carries no usable language tag.
const LANGUAGE_ALIASES: Record<string, string> = {
  ger: 'deu',
  fre: 'fra',
  cze: 'ces',
  dut: 'nld',
  gre: 'ell',
  chi: 'chi_sim',
  rum: 'ron',
  slo: 'slk',
  per: 'fas',
  arm: 'hye',
  geo: 'kat',
  ice: 'isl',
  mac: 'mkd',
  may: 'msa',
  bur: 'mya',
  tib: 'bod',
  wel: 'cym',
  baq: 'eus',
};

function tesseractLanguage(language: string | null | undefined): string {
  const code = (language || '').trim().toLowerCase();
  if (!code) {
    return 'eng';
  }
  return LANGUAGE_ALIASES[code] || code;
}

/**
 * OCR an image-based subtitle track (DVDSUB/VobSub, PGS) into SRT text.
 *
 * `subtitleStream` is the bitmap subtitle exactly as Jellyfin's `.sup`
 * endpoint returns it - an MKV wrapping a dvd_subtitle / PGS stream. We
 * extract the VobSub idx/sub with `mkvextract`, then OCR it with `subtile-ocr`
 * (which drives Tesseract). Timing comes from the subtitle's own timestamps,
 * so cue timing stays exact regardless of OCR text accuracy. Both binaries are
 * provided by the container image (see the backend Dockerfile) - this is only
 * ever reached for image tracks, so a text-only deployment never needs them.
 *
 * Returns SRT text in the same shape the text-subtitle path produces, so the
 * caller feeds it straight into cleanSubtitleText()/parseSubtitleCues().
 *
 * `threads` caps the CPU this single OCR job uses. subtile-ocr has no thread
 * flag, so the cap is applied via the two env vars its stack honours:
 * RAYON_NUM_THREADS (subtile-ocr's own Rust parallelism) and OMP_THREAD_LIMIT
 * (Tesseract's internal OpenMP). Left uncapped, one OCR saturates every core;
 * capping it leaves CPU for co-located services (e.g. Jellyfin transcoding) and
 * the live API. It's a per-user-integration config value (manifest `ocrThreads`).
 */
export async function imageSubtitleToSrt(
  subtitleStream: Buffer,
  language: string | null | undefined,
  threads: number = 2,
): Promise<string> {
  const directory = await fs.mkdtemp(join(tmpdir(), 'jellyfin-subocr-'));
  const inputPath = join(directory, 'track.mkv');
  const base = join(directory, 'track');
  const srtPath = join(directory, 'track.srt');
  // Clamp to a sane floor of 1; a non-finite/<=0 value falls back to 1 thread.
  const threadCount =
    Number.isFinite(threads) && threads >= 1 ? Math.floor(threads) : 1;
  // OCR of a full track is minutes of work; give it room but don't hang forever.
  // The thread cap only applies to subtile-ocr (the CPU-heavy OCR step);
  // mkvextract is a quick demux and isn't parallel.
  const execOptions = { timeout: 15 * 60 * 1000, maxBuffer: 64 * 1024 * 1024 };
  const ocrExecOptions = {
    ...execOptions,
    env: {
      ...process.env,
      RAYON_NUM_THREADS: String(threadCount),
      OMP_THREAD_LIMIT: String(threadCount),
    },
  };

  try {
    await fs.writeFile(inputPath, subtitleStream);

    // Extract the (single) subtitle track as VobSub idx/sub.
    await execFileAsync(
      'mkvextract',
      ['tracks', inputPath, `0:${base}`],
      execOptions,
    );

    // OCR the VobSub to SRT in the track's own language (thread-capped).
    await execFileAsync(
      'subtile-ocr',
      ['-l', tesseractLanguage(language), `${base}.idx`, '-o', srtPath],
      ocrExecOptions,
    );

    return await fs.readFile(srtPath, 'utf-8');
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}
