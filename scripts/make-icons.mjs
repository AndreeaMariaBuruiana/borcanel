// Generează iconițele PNG (pixel art) fără dependențe: un encoder PNG minimal.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const JAR = [
  '................',
  '...LLLLLLLLLL...',
  '...LllllllllL...',
  '....OIIIIIIO....',
  '...OIIIIIIIIO...',
  '..OIIIIIIIIIIO..',
  '..OGIIIIIIIIIO..',
  '..OGSSSSSSSSSO..',
  '..OKFFFFFFFFFO..',
  '..OKFFCCFFFFFO..',
  '..OFFFCCFFFFFO..',
  '..OFFFFFFFCCFO..',
  '..OFFFFFFFCCFO..',
  '...OFFFFFFFFO...',
  '....OOOOOOOO....',
  '................',
]
const PAL = { '.': [26, 28, 44], L: [148, 176, 194], l: [244, 244, 244], O: [244, 244, 244], I: [31, 34, 56], G: [86, 108, 134],
  F: [255, 205, 117], S: [255, 228, 180], K: [244, 244, 244], C: [239, 125, 87] }

function crc32(buf) {
  let c, crc = 0xffffffff
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function png(size) {
  const scale = size / 16
  const raw = Buffer.alloc(size * (size * 3 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0
    for (let x = 0; x < size; x++) {
      const ch = JAR[Math.floor(y / scale)][Math.floor(x / scale)]
      const [r, g, b] = PAL[ch]
      const i = y * (size * 3 + 1) + 1 + x * 3
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
for (const s of [192, 512]) writeFileSync(new URL(`../public/icon-${s}.png`, import.meta.url), png(s))
writeFileSync(new URL('../public/apple-touch-icon.png', import.meta.url), png(176))
console.log('icons ok')
