import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectImage } from '../utils/imageSize.js';

const png = (w, h) => {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};
const jpeg = (w, h) => {
  const b = Buffer.alloc(40);
  b[0] = 0xff; b[1] = 0xd8;
  b[2] = 0xff; b[3] = 0xe0; b.writeUInt16BE(16, 4); // an APP0 segment first, like real files
  b[20] = 0xff; b[21] = 0xc0; b.writeUInt16BE(17, 22); b[24] = 8;
  b.writeUInt16BE(h, 25); b.writeUInt16BE(w, 27);
  return b;
};
const webpLossless = (w, h) => {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'ascii'); b.write('WEBP', 8, 'ascii'); b.write('VP8L', 12, 'ascii');
  b[20] = 0x2f;
  b.writeUInt32LE((w - 1) | ((h - 1) << 14), 21);
  return b;
};

test('reads PNG, JPEG and WebP sizes from the bytes', () => {
  assert.deepEqual(inspectImage(png(1024, 768)), { mime: 'image/png', width: 1024, height: 768 });
  assert.deepEqual(inspectImage(jpeg(640, 480)), { mime: 'image/jpeg', width: 640, height: 480 });
  assert.deepEqual(inspectImage(webpLossless(800, 600)), { mime: 'image/webp', width: 800, height: 600 });
});

test('rejects things that are not images (html, svg, text, truncated data)', () => {
  assert.equal(inspectImage(Buffer.from('<html><script>alert(1)</script></html>'.padEnd(40))), null);
  assert.equal(inspectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'.padEnd(60))), null);
  assert.equal(inspectImage(Buffer.alloc(10)), null);
  assert.equal(inspectImage(null), null);
});
