import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function createPNG(width, height) {
  // Construct raw RGBA bitmap:
  // Context Bridge palette: Cyan-to-Indigo gradient with white bridge icon
  const rowLength = width * 4 + 1; // +1 for filter byte (0)
  const rawData = Buffer.alloc(rowLength * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowLength;
    rawData[rowOffset] = 0; // Filter type: None

    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const nx = x / width;
      const ny = y / height;

      // Distance from center
      const cx = (x - width / 2) / (width / 2);
      const cy = (y - height / 2) / (height / 2);
      const r = Math.sqrt(cx * cx + cy * cy);

      // Background rounded squircle
      const inIcon = Math.pow(Math.abs(cx), 3) + Math.pow(Math.abs(cy), 3) <= 0.85;

      if (!inIcon) {
        rawData[pixelOffset] = 0;
        rawData[pixelOffset + 1] = 0;
        rawData[pixelOffset + 2] = 0;
        rawData[pixelOffset + 3] = 0;
        continue;
      }

      // Gradient background (Deep Violet to Electric Cyan)
      let red = Math.floor(20 + 40 * (1 - ny));
      let green = Math.floor(120 + 90 * nx);
      let blue = Math.floor(220 + 35 * ny);
      let alpha = 255;

      // Draw stylized bridge arc or nodes
      // Two pillars / dots connected by an arch
      const archY = 0.6 - 0.3 * Math.sin(Math.PI * nx);
      const isArch = Math.abs(ny - archY) < 0.12 && nx > 0.2 && nx < 0.8;
      const isPillar1 = Math.abs(nx - 0.28) < 0.08 && ny > 0.4 && ny < 0.75;
      const isPillar2 = Math.abs(nx - 0.72) < 0.08 && ny > 0.4 && ny < 0.75;
      const isNode = (Math.hypot(nx - 0.5, ny - 0.32) < 0.14);

      if (isArch || isPillar1 || isPillar2 || isNode) {
        red = 255;
        green = 255;
        blue = 255;
      }

      rawData[pixelOffset] = red;
      rawData[pixelOffset + 1] = green;
      rawData[pixelOffset + 2] = blue;
      rawData[pixelOffset + 3] = alpha;
    }
  }

  const deflated = zlib.deflateSync(rawData);

  function crc32(buf) {
    let crc = 0 ^ (-1);
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ (-1)) >>> 0;
  }

  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }

  function makeChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    const chunkData = Buffer.concat([typeBuf, data]);
    crcBuf.writeUInt32BE(crc32(chunkData), 0);
    return Buffer.concat([len, chunkData, crcBuf]);
  }

  // PNG Signature
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA color type
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const ihdrChunk = makeChunk('IHDR', ihdr);
  const idatChunk = makeChunk('IDAT', deflated);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

const iconsDir = path.resolve('public', 'icons');
fs.mkdirSync(iconsDir, { recursive: true });

for (const size of [16, 48, 128]) {
  const png = createPNG(size, size);
  fs.writeFileSync(path.join(iconsDir, `icon${size}.png`), png);
  console.log(`Generated icon${size}.png (${size}x${size})`);
}
