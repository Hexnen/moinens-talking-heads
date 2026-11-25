// A JPEG's EXIF Orientation tag (1-8) from its first bytes, pure, no DOM (wave 2 T6). The header size (image-size.mjs) is
// the STORED size; createImageBitmap(blob) turns the picture by its EXIF orientation (imageOrientation "from-image"), so
// for orientations 5-8 (a phone photo taken upright) the stored width and height are swapped in the output, and a resize
// box built from the stored size stretches it. player.mjs decodes such a picture whole and scales it from the bitmap.
// 1 = no EXIF, no Orientation tag, not a JPEG or not enough bytes (nothing to turn).

const u16 = (b, i, le) => (le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
const u32 = (b, i, le) => (le ? (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0 : ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]));

/** @param {Uint8Array} b the first bytes of the file -> 1..8 */
export function jpegOrientation(b) {
  if (!(b instanceof Uint8Array) || b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return 1;
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
    if (m === 0xda || m === 0xd9) return 1;                    // image data: no EXIF before it
    const len = u16(b, i + 2, false);
    if (len < 2) return 1;
    const s = i + 4;                                           // segment data
    if (m === 0xe1 && len >= 16 && s + 14 <= b.length && b[s] === 0x45 && b[s + 1] === 0x78 && b[s + 2] === 0x69 && b[s + 3] === 0x66 && b[s + 4] === 0 && b[s + 5] === 0) {
      const t = s + 6;                                         // TIFF header
      const le = b[t] === 0x49 && b[t + 1] === 0x49;
      if (!le && !(b[t] === 0x4d && b[t + 1] === 0x4d)) return 1;
      const end = Math.min(b.length, i + 2 + len);
      const ifd = t + u32(b, t + 4, le);
      if (ifd + 2 > end) return 1;
      const n = u16(b, ifd, le);
      for (let k = 0; k < n; k++) {
        const e = ifd + 2 + k * 12;
        if (e + 12 > end) return 1;
        if (u16(b, e, le) === 0x0112) { const v = u16(b, e + 8, le); return v >= 1 && v <= 8 ? v : 1; }
      }
      return 1;
    }
    i += 2 + len;
  }
  return 1;
}

/** Does this orientation swap width and height (90 / 270 degrees, mirrored or not)? */
export const swapsSides = (o) => o >= 5 && o <= 8;
