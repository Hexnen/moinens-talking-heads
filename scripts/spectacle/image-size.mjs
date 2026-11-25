// A picture's pixel size from its first bytes (PNG, GIF, WebP, JPEG), pure, no DOM. The spectacle warm-up (player.mjs
// warm) needs the size BEFORE it decodes, so that one createImageBitmap(blob, { resize }) decodes AND scales off the main
// thread (wave 1 perf P1: createImageBitmap(<img>) decoded and resized on the main thread, 27-29 ms per picture).
// null = unknown format or not enough bytes (the caller then decodes first and asks the bitmap).

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b, i) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));
const ok = (w, h) => (w > 0 && h > 0 && w < 65536 && h < 65536 ? { w, h } : null);

/** @param {Uint8Array} b the first bytes of the file (64 KB is plenty unless a JPEG carries a huge EXIF block) */
export function imageSize(b) {
  if (!(b instanceof Uint8Array) || b.length < 12) return null;
  // PNG: signature, then the IHDR chunk (width, height at 16 / 20)
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return b.length >= 24 ? ok(u32be(b, 16), u32be(b, 20)) : null;
  // GIF87a / GIF89a: logical screen size
  if (ascii(b, 0, 3) === "GIF") return ok(u16le(b, 6), u16le(b, 8));
  // WebP: RIFF....WEBP + VP8 / VP8L / VP8X
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP" && b.length >= 30) {
    const fmt = ascii(b, 12, 4);
    if (fmt === "VP8 ") return (b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) ? ok(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff) : null;
    if (fmt === "VP8L") { if (b[20] !== 0x2f) return null; const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return ok((v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1); }
    if (fmt === "VP8X") return ok(u24le(b, 24) + 1, u24le(b, 27) + 1);
    return null;
  }
  // JPEG: walk the markers to the first SOFn (C0-CF except C4 DHT, C8 JPG, CC DAC)
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }                       // fill byte
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }   // no length
      const len = u16be(b, i + 2);
      if (len < 2) return null;
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(u16be(b, i + 7), u16be(b, i + 5));
      if (m === 0xda || m === 0xd9) return null;              // image data before any frame header
      i += 2 + len;
    }
    return null;
  }
  return null;
}

/** The decode size for a picture of w x h kept at most `max` on its longer side; a picture at most `slack` x max is
 *  kept as it is (no resize at all: 941 x 1672 set pictures are 1.09 x 1536). -> { w, h, resize } */
export function decodeSize(w, h, max = 1536, slack = 1.125) {
  const long = Math.max(w, h, 1);
  if (long <= max * slack) return { w, h, resize: false };
  const k = max / long;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), resize: true };
}
