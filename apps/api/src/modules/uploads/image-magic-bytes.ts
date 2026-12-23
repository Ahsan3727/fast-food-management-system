/**
 * Validates raw file header magic bytes (`SEC-16`) so spoofed MIME headers cannot
 * disguise HTML/SVG/executables as images.
 */
export function detectImageMimeFromMagicBytes(buf: Buffer | undefined): string | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" + 4 bytes size + "WEBP"
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // AVIF: ISO BMFF box "ftyp" at offset 4 with major/compat brand "avif" or "avis"
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brandSlice = buf.subarray(8, Math.min(buf.length, 32)).toString('ascii');
    if (brandSlice.includes('avif') || brandSlice.includes('avis')) {
      return 'image/avif';
    }
  }

  return null;
}
