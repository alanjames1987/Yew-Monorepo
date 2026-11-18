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

// Image subtitle containers we can turn into a VobSub (idx/sub) for OCR.
// Detected by magic bytes rather than the codec hint, because Jellyfin's
// `.sup` endpoint hands back a different container per format:
//   - DVDSUB (dvd_subtitle) comes back as an MKV wrapping the bitmap stream
//     (Matroska EBML magic 1A 45 DF A3) - mkvextract reads it directly.
//   - PGS (hdmv_pgs_subtitle) comes back as a raw PGS `.sup` bitstream
//     (magic "PG" = 50 47), which is NOT Matroska; we transcode it to a
//     dvdsub-in-MKV with ffmpeg first so the same mkvextract path applies.
const MATROSKA_MAGIC = Buffer.from([0x1a, 0x45, 0xdf, 0xa3]);
const PGS_MAGIC = Buffer.from([0x50, 0x47]); // "PG"

type ImageSubtitleFormat = 'matroska' | 'pgs' | 'unknown';

function detectImageSubtitleFormat(buffer: Buffer): ImageSubtitleFormat {
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(MATROSKA_MAGIC)) {
    return 'matroska';
  }
  if (buffer.length >= 2 && buffer.subarray(0, 2).equals(PGS_MAGIC)) {
    return 'pgs';
  }
  return 'unknown';
}

/**
 * OCR an image-based subtitle track (DVDSUB/VobSub, PGS) into SRT text.
 *
 * `subtitleStream` is the bitmap subtitle exactly as Jellyfin's `.sup`
 * endpoint returns it. DVDSUB arrives MKV-wrapped and is read directly; PGS
 * arrives as a raw `.sup` bitstream and is first transcoded to a dvdsub-in-MKV
 * with ffmpeg (see detectImageSubtitleFormat). Either way we then extract the
 * VobSub idx/sub with `mkvextract` and OCR it with `subtile-ocr` (which drives
 * Tesseract). ffmpeg/mkvextract/subtile-ocr are provided by the container image
 * (see the backend Dockerfile) - this is only ever reached for image tracks, so
 * a text-only deployment never needs them. An unrecognised container throws, and
 * the caller treats a single failed track as skippable (see handleDownloadSubtitle).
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
  const mkvPath = join(directory, 'track.mkv');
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
    const format = detectImageSubtitleFormat(subtitleStream);
    if (format === 'matroska') {
      // DVDSUB arrives already MKV-wrapped - mkvextract reads it as-is.
      await fs.writeFile(mkvPath, subtitleStream);
    } else if (format === 'pgs') {
      // Normalise raw PGS into a dvdsub-in-MKV so the VobSub path below is
      // identical to DVDSUB. ffmpeg transcodes the bitmap; PGS is full-colour
      // and dvdsub is 4-colour, but high-contrast subtitle text still OCRs.
      //
      // -copyts is ESSENTIAL: without it ffmpeg rebases the output timeline to
      // zero, so a track that starts partway into the film (e.g. first cue at
      // 108s) would OCR as starting at 00:00:00 - every cue START time shifted
      // earlier by the stream's start offset. Cue start times are the useful
      // signal (finding where a quote is said), so they must stay absolute.
      // (dvdsub drops per-cue durations, so cue END times are approximate - we
      // don't rely on them.)
      const supPath = join(directory, 'track.sup');
      await fs.writeFile(supPath, subtitleStream);
      await execFileAsync(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-copyts',
          '-i',
          supPath,
          '-c:s',
          'dvdsub',
          mkvPath,
        ],
        execOptions,
      );
    } else {
      throw new Error(
        `Unsupported image subtitle container (first bytes: ${subtitleStream
          .subarray(0, 4)
          .toString('hex')})`,
      );
    }

    // Extract the (single) subtitle track as VobSub idx/sub.
    await execFileAsync(
      'mkvextract',
      ['tracks', mkvPath, `0:${base}`],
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
