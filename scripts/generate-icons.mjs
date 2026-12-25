import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const __dirname = dirname(fileURLToPath(import.meta.url));
const publicDir = join(__dirname, "..", "public");

// Precomputed CRC32 lookup table for PNG chunk checksums
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type 0
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }
  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Signed distance helpers in normalized 512x512 icon space
function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const denom = bax * bax + bay * bay || 1;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / denom));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function pointInPolygon(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function sdPolygon(px, py, poly) {
  let minDist = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    minDist = Math.min(minDist, sdSegment(px, py, ax, ay, bx, by));
  }
  return pointInPolygon(px, py, poly) ? -minDist : minDist;
}

function renderSetlistIcon(
  size,
  { maskable = false, opaqueSquare = false } = {},
) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = 512 / size;
  const aa = Math.max(1.0, scale * 0.85);

  const bg = [11, 14, 20]; // #0b0e14
  const amber = [245, 158, 11]; // #f59e0b
  const amberLight = [251, 191, 36]; // #fbbf24

  // Maskable icons scale artwork slightly inward (0.82x) so Android circular/squircle masks never clip
  const artScale = maskable ? 0.82 : 1.0;
  const flagPoly = [
    [352, 140],
    [414, 160],
    [414, 204],
    [352, 184],
  ];

  const blend = (dst, src, alpha) => {
    if (alpha <= 0) return;
    const a = Math.min(1, alpha);
    dst[0] = dst[0] * (1 - a) + src[0] * a;
    dst[1] = dst[1] * (1 - a) + src[1] * a;
    dst[2] = dst[2] * (1 - a) + src[2] * a;
    dst[3] = dst[3] * (1 - a) + 255 * a;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ux = (x + 0.5) * scale;
      const uy = (y + 0.5) * scale;

      const pixel = [0, 0, 0, 0];

      if (maskable || opaqueSquare) {
        pixel[0] = bg[0];
        pixel[1] = bg[1];
        pixel[2] = bg[2];
        pixel[3] = 255;
      } else {
        const dCard = sdRoundedRect(ux, uy, 256, 256, 256, 256, 112);
        const cardAlpha = Math.max(0, Math.min(1, 0.5 - dCard / aa));
        if (cardAlpha <= 0) continue;
        pixel[0] = bg[0];
        pixel[1] = bg[1];
        pixel[2] = bg[2];
        pixel[3] = Math.round(cardAlpha * 255);
      }

      // Transform into artwork space
      const ax = (ux - 256) / artScale + 256;
      const ay = (uy - 256) / artScale + 256;
      const artAa = aa / artScale;

      // Subtle inner amber frame
      if (!maskable) {
        const dRing =
          Math.abs(sdRoundedRect(ax, ay, 256, 256, 232, 232, 92)) - 5;
        const ringAlpha = Math.max(0, Math.min(1, 0.5 - dRing / artAa)) * 0.35;
        blend(pixel, amber, ringAlpha);
      } else {
        const dRing =
          Math.abs(sdRoundedRect(ax, ay, 256, 256, 224, 224, 88)) - 5;
        const ringAlpha = Math.max(0, Math.min(1, 0.5 - dRing / artAa)) * 0.28;
        blend(pixel, amber, ringAlpha);
      }

      // Three horizontal rounded setlist lines
      const dLine1 = sdSegment(ax, ay, 128, 176, 296, 176) - 14;
      const dLine2 = sdSegment(ax, ay, 128, 264, 256, 264) - 14;
      const dLine3 = sdSegment(ax, ay, 128, 352, 248, 352) - 14;

      // Eighth-note head (circle at 300, 326, r=52) & vertical stem (x: 318..352, y: 140..326)
      const dNoteHead = Math.hypot(ax - 300, ay - 326) - 52;
      const dStem = sdRoundedRect(ax, ay, 335, 233, 17, 93, 4);

      const dPrimaryAmber = Math.min(dLine1, dLine2, dLine3, dNoteHead, dStem);
      const amberAlpha = Math.max(0, Math.min(1, 0.5 - dPrimaryAmber / artAa));
      blend(pixel, amber, amberAlpha);

      // Eighth-note flag (#fbbf24)
      const dFlag = sdPolygon(ax, ay, flagPoly);
      const flagAlpha = Math.max(0, Math.min(1, 0.5 - dFlag / artAa));
      blend(pixel, amberLight, flagAlpha);

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(pixel[0]);
      buf[idx + 1] = Math.round(pixel[1]);
      buf[idx + 2] = Math.round(pixel[2]);
      buf[idx + 3] = Math.round(pixel[3]);
    }
  }

  return encodeRgbaPng(size, size, buf);
}

const targets = [
  { file: "apple-touch-icon.png", size: 180, opts: { opaqueSquare: true } },
  { file: "pwa-192x192.png", size: 192, opts: {} },
  { file: "pwa-512x512.png", size: 512, opts: {} },
  { file: "pwa-maskable-512x512.png", size: 512, opts: { maskable: true } },
];

for (const t of targets) {
  const png = renderSetlistIcon(t.size, t.opts);
  writeFileSync(join(publicDir, t.file), png);
  console.log(`Generated public/${t.file} (${png.length} bytes)`);
}
