import { detectImageMimeFromMagicBytes } from './image-magic-bytes';

describe('detectImageMimeFromMagicBytes (SEC-16)', () => {
  it('accepts valid JPEG, PNG, WebP, and AVIF magic headers', () => {
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);
    const avif = Buffer.concat([Buffer.alloc(4), Buffer.from('ftypavif'), Buffer.alloc(8)]);

    expect(detectImageMimeFromMagicBytes(jpg)).toBe('image/jpeg');
    expect(detectImageMimeFromMagicBytes(png)).toBe('image/png');
    expect(detectImageMimeFromMagicBytes(webp)).toBe('image/webp');
    expect(detectImageMimeFromMagicBytes(avif)).toBe('image/avif');
  });

  it('rejects HTML/SVG/PE executables masquerading with fake extensions', () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const html = Buffer.from('<!DOCTYPE html><html><script>evil()</script></html>');
    const exe = Buffer.from('MZ\x90\x00\x03\x00\x00\x00This program cannot run');
    const tiny = Buffer.from([0xff, 0xd8, 0xff]);

    expect(detectImageMimeFromMagicBytes(svg)).toBeNull();
    expect(detectImageMimeFromMagicBytes(html)).toBeNull();
    expect(detectImageMimeFromMagicBytes(exe)).toBeNull();
    expect(detectImageMimeFromMagicBytes(tiny)).toBeNull();
    expect(detectImageMimeFromMagicBytes(undefined)).toBeNull();
  });
});
