// 리플렛 PDF 1쪽은 바깥면, 2쪽은 안쪽면. 재단선(TrimBox) 기준으로 자르고
// 긴 변을 3000px WebP로 만듭니다. PDF 파일 자체는 저장하지 않습니다.
import {PDFDocument} from 'pdf-lib'
import {canvasToWebp, SLIDE_WEBP_QUALITY} from './pdfSlides'

export const LEAFLET_LONG_EDGE = 3000
export const LEAFLET_WEBP_QUALITY = SLIDE_WEBP_QUALITY

function trimBoxOf(page) {
  const box = page.getTrimBox()
  if (box && box.width > 1 && box.height > 1) return box
  return page.getCropBox()
}

async function renderTrimmedPage(pdf, lib, pageNumber) {
  const trim = trimBoxOf(lib.getPage(pageNumber - 1))
  const page = await pdf.getPage(pageNumber)
  const long = Math.max(trim.width, trim.height)
  const scale = LEAFLET_LONG_EDGE / long
  const viewport = page.getViewport({scale})
  const full = document.createElement('canvas')
  full.width = Math.max(1, Math.ceil(viewport.width))
  full.height = Math.max(1, Math.ceil(viewport.height))
  const context = full.getContext('2d', {alpha: false})
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, full.width, full.height)
  await page.render({canvasContext: context, viewport}).promise

  const mapped = viewport.convertToViewportRectangle([
    trim.x,
    trim.y,
    trim.x + trim.width,
    trim.y + trim.height,
  ])
  let left = Math.min(mapped[0], mapped[2])
  let top = Math.min(mapped[1], mapped[3])
  let width = Math.abs(mapped[2] - mapped[0])
  let height = Math.abs(mapped[3] - mapped[1])
  left = Math.max(0, Math.floor(left))
  top = Math.max(0, Math.floor(top))
  width = Math.max(1, Math.min(full.width - left, Math.round(width)))
  height = Math.max(1, Math.min(full.height - top, Math.round(height)))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const output = canvas.getContext('2d', {alpha: false})
  output.drawImage(full, left, top, width, height, 0, 0, width, height)
  const blob = await canvasToWebp(canvas, LEAFLET_WEBP_QUALITY)
  if (typeof page.cleanup === 'function') page.cleanup()
  return {blob, width, height}
}

export async function renderLeafletSides(pdfjs, bytes, onProgress) {
  const source = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const lib = await PDFDocument.load(source.slice(0))
  if (lib.getPageCount() < 2) {
    throw new Error('바깥면과 안쪽면, 두 쪽이 있는 PDF를 넣어 주세요.')
  }
  const pdf = await pdfjs.getDocument({data: source.slice(0)}).promise
  try {
    if (onProgress) onProgress('바깥면 변환 중')
    const outside = await renderTrimmedPage(pdf, lib, 1)
    if (onProgress) onProgress('안쪽면 변환 중')
    const inside = await renderTrimmedPage(pdf, lib, 2)
    return {outside, inside}
  } finally {
    await pdf.destroy()
  }
}
