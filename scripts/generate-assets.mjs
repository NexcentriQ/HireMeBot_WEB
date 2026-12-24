// Generates the app icon, Android adaptive-icon layers and splash image from
// the HireMeBot briefcase mark (same artwork as the web favicon, in a 64-unit
// design grid). Dependency-free: PNG encoding uses node:zlib only.
//
//   node scripts/generate-assets.mjs        # writes assets/images/*.png
//
// The generated PNGs are committed; re-run only when the artwork changes.
import { Buffer } from 'node:buffer'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'images')
mkdirSync(outDir, { recursive: true })

const PRIMARY = [0x25, 0x63, 0xeb] // #2563eb
const WHITE = [0xff, 0xff, 0xff]

// ---- PNG encoding ----------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([length, typeBuf, data, crc])
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 6 // RGBA
  const rowSize = size * 4 + 1
  const raw = Buffer.alloc(rowSize * size)
  for (let y = 0; y < size; y++) {
    raw[y * rowSize] = 0
    rgba.copy(raw, y * rowSize + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// ---- Glyph geometry (64-unit design grid) ---------------------------------
function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = x < x0 + r ? x0 + r : x > x1 - r ? x1 - r : x
  const cy = y < y0 + r ? y0 + r : y > y1 - r ? y1 - r : y
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}
/** 'solid' = white body/handle, 'hole' = the lock circle, null = outside the glyph. */
function glyph(x, y) {
  if ((x - 32) ** 2 + (y - 36) ** 2 <= 16) return 'hole'
  if (inRoundRect(x, y, 16, 24, 48, 48, 4)) return 'solid'
  // Handle: 3-unit stroke along M26 24 v-4 a2 2 0 0 1 2-2 h8 a2 2 0 0 1 2 2 v4
  if (y >= 20 && y <= 24 && ((x >= 24.5 && x <= 27.5) || (x >= 36.5 && x <= 39.5))) return 'solid'
  if (x >= 28 && x <= 36 && y >= 16.5 && y <= 19.5) return 'solid'
  for (const [cx, left] of [[28, true], [36, false]]) {
    const inQuadrant = left ? x <= cx && y <= 20 : x >= cx && y <= 20
    const d = Math.hypot(x - cx, y - 20)
    if (inQuadrant && d >= 0.5 && d <= 3.5) return 'solid'
  }
  return null
}

// ---- Rendering --------------------------------------------------------------
const SS = 3 // 3x3 supersampling

/**
 * @param {number} size output size in px
 * @param {{scale:number, solidColor:number[], holeColor:number[]|null, background:number[]|null}} o
 *   scale: glyph height as a fraction of the canvas (centred on its bounding box).
 */
function render(size, { scale, solidColor, holeColor, background }) {
  const buf = Buffer.alloc(size * size * 4)
  // Glyph bounding box in the grid: x 16..48, y 16.5..48 → centre (32, 32.25), height 31.5.
  const unit = (size * scale) / 31.5
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = 32 + (px + (sx + 0.5) / SS - size / 2) / unit
          const y = 32.25 + (py + (sy + 0.5) / SS - size / 2) / unit
          const hit = glyph(x, y)
          let c = null
          if (hit === 'solid') c = solidColor
          else if (hit === 'hole') c = holeColor ?? background
          else c = background
          if (c) {
            r += c[0]; g += c[1]; b += c[2]; a += 255
          }
        }
      }
      const n = SS * SS
      const o = (py * size + px) * 4
      const alpha = a / n
      // Un-premultiply so semi-transparent edges keep the right colour.
      const k = a === 0 ? 0 : 255 / a
      buf[o] = Math.round(r * k)
      buf[o + 1] = Math.round(g * k)
      buf[o + 2] = Math.round(b * k)
      buf[o + 3] = Math.round(alpha)
    }
  }
  return encodePng(size, buf)
}

const files = {
  // Store icon: opaque (iOS rejects alpha), full-bleed; the OS applies its own mask.
  'icon.png': render(1024, { scale: 0.5, solidColor: WHITE, holeColor: PRIMARY, background: PRIMARY }),
  // Android adaptive icon: glyph inside the 66% safe zone on a transparent layer.
  'android-icon-foreground.png': render(1024, { scale: 0.4, solidColor: WHITE, holeColor: null, background: null }),
  'android-icon-background.png': render(1024, { scale: 0.01, solidColor: PRIMARY, holeColor: PRIMARY, background: PRIMARY }),
  // Themed (monochrome) icon: any opaque colour; the OS tints it.
  'android-icon-monochrome.png': render(1024, { scale: 0.4, solidColor: [0, 0, 0], holeColor: null, background: null }),
  // Splash: white glyph on transparent; the splash screen supplies the blue background.
  'splash-icon.png': render(1024, { scale: 0.6, solidColor: WHITE, holeColor: null, background: null })
}

for (const [name, png] of Object.entries(files)) {
  writeFileSync(resolve(outDir, name), png)
  console.log(`wrote assets/images/${name} (${png.length} bytes)`)
}
