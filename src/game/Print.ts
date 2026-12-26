import { OrthographicCamera, UnsignedByteType, WebGLRenderTarget } from 'three'
import type { Scene, WebGLRenderer } from 'three'
import { Coverage } from '../sim/Coverage.ts'
import { SHEET } from '../sim/Path.ts'

export type Crop = 'whole' | 'square' | 'tall'
/** Width over height. The tall one fits a phone's screen. */
const SHAPE = { whole: (SHEET.w + 6) / (SHEET.h + 6), square: 1, tall: 9 / 19.5 }
export const LONG = 2400 // pixels along the longer side

/** The part of the sheet that's in a picture (m). The smaller ones slide along to wherever there's the most paint. */
export function frame(crop: Crop, owner: Uint8Array) {
  if (crop === 'whole') return { x: -3, z: -3, w: SHEET.w + 6, h: SHEET.h + 6 }
  const h = SHEET.h - 12, w = h * SHAPE[crop], cols = Coverage.cols, k = cols / SHEET.w, wide = Math.round(w * k), sums = new Float64Array(cols + 1)
  for (let i = 0; i < cols; i++) { let n = 0; for (let j = 0; j < Coverage.rows; j++) if (owner[j * cols + i]) n++; sums[i + 1] = sums[i]! + n }
  let best = -1, x = (SHEET.w - w) / 2
  for (let i = Math.ceil(4 * k); i + wide <= cols - 4 * k; i++) { const n = sums[i + wide]! - sums[i]!; if (n > best) { best = n; x = i / k } }
  return { x, z: 4, w, h }
}

/** Draws the finished painting again, bigger than the screen, and makes a JPEG of it. Nothing leaves the device. */
export async function print(gl: WebGLRenderer, scene: Scene, owner: Uint8Array, crop: Crop, long = LONG) {
  const { x, z, w, h } = frame(crop, owner), size = Math.min(long, gl.capabilities.maxTextureSize), W = Math.round(w >= h ? size : size * w / h), H = Math.round(w >= h ? size * h / w : size)
  const camera = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 200), target = new WebGLRenderTarget(W, H, { samples: 4, type: UnsignedByteType })
  camera.position.set(x + w / 2, 100, z + h / 2); camera.up.set(0, 0, -1); camera.lookAt(x + w / 2, 0, z + h / 2); camera.updateMatrixWorld()
  const pixels = new Uint8ClampedArray(W * H * 4)
  gl.setRenderTarget(target); gl.clear(); gl.render(scene, camera); gl.readRenderTargetPixels(target, 0, 0, W, H, pixels); gl.setRenderTarget(null); target.dispose()
  const canvas = document.createElement('canvas'), x2d = canvas.getContext('2d')!, row = W * 4, image = x2d.createImageData(W, H)
  canvas.width = W; canvas.height = H
  // WebGL starts from the bottom row. There's no light through paper, so it's opaque.
  for (let j = 0; j < H; j++) image.data.set(pixels.subarray((H - 1 - j) * row, (H - j) * row), j * row)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255
  x2d.putImageData(image, 0, 0)
  return await new Promise<Blob>((yes, no) => canvas.toBlob(b => b ? yes(b) : no(new Error('No picture')), 'image/jpeg', 0.9))
}

/** Opens the device's own share sheet, or downloads the picture where there isn't one. */
export async function share(picture: Blob, name: string) {
  const file = new File([picture], `${name}.jpg`, { type: 'image/jpeg' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return } catch (error) { if ((error as Error).name === 'AbortError') return }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file); a.download = file.name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
