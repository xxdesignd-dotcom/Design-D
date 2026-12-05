// 고른 PDF 쪽을 가로 슬라이드용 WebP로 바꿉니다. PDF 파일 자체는 저장하지 않습니다.

export const SLIDE_LONG_EDGE = 2400
export const SLIDE_WEBP_QUALITY = 0.85

export function parsePageSpec(text, pageCount) {
  const raw = String(text || '')
  if (!raw.trim()) return {status: 'empty', pages: []}
  const trimmed = raw.trim()
  if (trimmed.endsWith(',') || trimmed.endsWith('-')) return {status: 'incomplete', pages: []}

  const tokens = trimmed.split(',').map((part) => part.trim()).filter(Boolean)
  const pages = []
  const missing = []
  for (const token of tokens) {
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token)
    const single = /^(\d+)$/.exec(token)
    if (!range && !single) {
      return {status: 'invalid', pages: [], error: '3-8, 12처럼 입력해 주세요.'}
    }
    let start = Number((range || single)[1])
    let end = Number(range ? range[2] : single[1])
    if (start > end) {
      const swap = start
      start = end
      end = swap
    }
    for (let page = start; page <= end; page += 1) {
      if (page < 1 || page > pageCount) missing.push(page)
      else pages.push(page)
    }
  }
  if (missing.length) {
    return {status: 'invalid', pages: [], error: `없는 쪽: ${[...new Set(missing)].join(', ')}`}
  }
  return {status: 'ok', pages: [...new Set(pages)].sort((a, b) => a - b)}
}

export function formatPageSpec(pages) {
  const sorted = [...pages].sort((a, b) => a - b)
  if (!sorted.length) return ''
  const parts = []
  let start = sorted[0]
  let prev = sorted[0]
  for (let index = 1; index <= sorted.length; index += 1) {
    const page = sorted[index]
    if (page === prev + 1) {
      prev = page
      continue
    }
    parts.push(start === prev ? String(start) : `${start}-${prev}`)
    start = page
    prev = page
  }
  return parts.join(', ')
}

// cover: 고른 쪽 중 맨 앞만 단독, 이후 두 쪽씩. pairs: 처음부터 두 쪽씩. single: 한 쪽씩.
export function groupPages(pages, mode) {
  const sorted = [...pages].sort((a, b) => a - b)
  const groups = []
  if (mode === 'single') {
    sorted.forEach((page) => groups.push([page]))
    return groups
  }
  if (mode === 'pairs') {
    for (let index = 0; index < sorted.length; index += 2) groups.push(sorted.slice(index, index + 2))
    return groups
  }
  if (!sorted.length) return groups
  groups.push([sorted[0]])
  for (let index = 1; index < sorted.length; index += 2) groups.push(sorted.slice(index, index + 2))
  return groups
}

// 묶기 방식대로 전체 쪽을 펼침면 묶음으로 나눕니다. 선택 여부와는 따로입니다.
export function previewClusters(pageCount, mode) {
  const pages = Array.from({length: pageCount}, (_, index) => index + 1)
  return groupPages(pages, mode)
}

function slotSize(aspects, longEdge) {
  const widthOverHeight = aspects.reduce((sum, aspect) => sum + aspect, 0)
  if (widthOverHeight >= 1) {
    return {
      width: longEdge,
      height: Math.max(1, Math.round(longEdge / widthOverHeight)),
    }
  }
  return {
    width: Math.max(1, Math.round(longEdge * widthOverHeight)),
    height: longEdge,
  }
}

async function paintPage(page, width, height) {
  const base = page.getViewport({scale: 1})
  const viewport = page.getViewport({scale: height / base.height})
  const source = document.createElement('canvas')
  source.width = Math.max(1, Math.round(viewport.width))
  source.height = Math.max(1, Math.round(viewport.height))
  const sourceContext = source.getContext('2d', {alpha: false})
  sourceContext.fillStyle = '#ffffff'
  sourceContext.fillRect(0, 0, source.width, source.height)
  await page.render({canvasContext: sourceContext, viewport}).promise
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const context = canvas.getContext('2d', {alpha: false})
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function renderGroupCanvas(pdf, pageNumbers, longEdge = SLIDE_LONG_EDGE) {
  const pages = []
  for (const pageNumber of pageNumbers) pages.push(await pdf.getPage(pageNumber))
  const aspects = pages.map((page) => {
    const viewport = page.getViewport({scale: 1})
    return viewport.width / viewport.height
  })
  const size = slotSize(aspects, longEdge)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext('2d', {alpha: false})
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)

  let x = 0
  for (let index = 0; index < pages.length; index += 1) {
    const slotWidth =
      index === pages.length - 1 ? canvas.width - x : Math.max(1, Math.round(canvas.height * aspects[index]))
    const painted = await paintPage(pages[index], slotWidth, canvas.height)
    context.drawImage(painted, x, 0)
    x += slotWidth
    if (typeof pages[index].cleanup === 'function') pages[index].cleanup()
  }
  return canvas
}

export function canvasToWebp(canvas, quality = SLIDE_WEBP_QUALITY) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('이 브라우저는 WebP 저장을 지원하지 않습니다.'))
          return
        }
        resolve(blob)
      },
      'image/webp',
      quality,
    )
  })
}

export async function renderThumbnail(pdf, pageNumber, longEdge = 160) {
  const page = await pdf.getPage(pageNumber)
  const base = page.getViewport({scale: 1})
  const viewport = page.getViewport({scale: longEdge / Math.max(base.width, base.height)})
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const context = canvas.getContext('2d', {alpha: false})
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({canvasContext: context, viewport}).promise
  if (typeof page.cleanup === 'function') page.cleanup()
  return canvas.toDataURL('image/jpeg', 0.72)
}

export async function renderSlideBlobs(pdf, pages, mode, options = {}) {
  const longEdge = options.longEdge || SLIDE_LONG_EDGE
  const quality = options.quality ?? SLIDE_WEBP_QUALITY
  const groups = groupPages(pages, mode)
  const images = []
  for (let index = 0; index < groups.length; index += 1) {
    const canvas = await renderGroupCanvas(pdf, groups[index], longEdge)
    const blob = await canvasToWebp(canvas, quality)
    if (options.onProgress) options.onProgress({done: index + 1, count: groups.length})
    images.push({
      pages: groups[index],
      width: canvas.width,
      height: canvas.height,
      bytes: blob.size,
      type: blob.type,
      blob,
    })
  }
  return images
}
