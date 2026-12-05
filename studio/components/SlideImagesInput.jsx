import {useEffect, useRef, useState} from 'react'
import {Box, Button, Dialog, Flex, Stack, Text} from '@sanity/ui'
import {insert, set, useClient} from 'sanity'
import {randomKey} from '@sanity/util/content'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {dragHasFiles, isPdfFile, registerPdfOpener} from '../lib/pdfDrop'
import {groupPages, previewClusters, renderSlideBlobs, renderThumbnail} from '../lib/pdfSlides'

let pdfjsPromise = null

function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
      return pdfjs
    })
  }
  return pdfjsPromise
}

function fileBase(name) {
  return (
    String(name || 'slide')
      .replace(/\.pdf$/i, '')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 48) || 'slide'
  )
}

const SPREAD_MODES = [
  {value: 'cover', label: '첫 쪽 단독 + 이후 두 쪽씩'},
  {value: 'pairs', label: '처음부터 두 쪽씩'},
  {value: 'single', label: '한 쪽씩 (안 묶음)'},
]

function ThumbnailPane({pdfRef, jobRef, pageCount, selected, mode, busy, onPageClick, onGroupClick}) {
  const scrollerRef = useRef(null)
  const urlsRef = useRef({})
  const queueRef = useRef([])
  const pumpingRef = useRef(false)
  const paintingRef = useRef(new Set())
  const [urls, setUrls] = useState({})
  const clusters = previewClusters(pageCount, mode)
  const selectedSet = new Set(selected)

  useEffect(() => {
    const root = scrollerRef.current
    const pdf = pdfRef.current
    if (!root || !pdf || !pageCount) return undefined
    const job = jobRef.current

    function enqueue(pages) {
      const queued = new Set(queueRef.current)
      const fresh = pages.filter(
        (page) => !urlsRef.current[page] && !queued.has(page) && !paintingRef.current.has(page),
      )
      if (!fresh.length) return
      queueRef.current = [...fresh, ...queueRef.current]
      pump()
    }

    async function pump() {
      if (pumpingRef.current) return
      pumpingRef.current = true
      try {
        while (queueRef.current.length && job === jobRef.current) {
          const page = queueRef.current.shift()
          if (!page || urlsRef.current[page]) continue
          paintingRef.current.add(page)
          try {
            const url = await renderThumbnail(pdf, page)
            if (job !== jobRef.current) return
            urlsRef.current = {...urlsRef.current, [page]: url}
            setUrls(urlsRef.current)
          } catch (error) {
            // 한 쪽을 그리지 못해도 다음 쪽은 계속 그립니다.
          } finally {
            paintingRef.current.delete(page)
          }
          await new Promise((resolve) => setTimeout(resolve, 0))
        }
      } finally {
        pumpingRef.current = false
        if (queueRef.current.length && job === jobRef.current) pump()
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = []
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          const page = Number(entry.target.getAttribute('data-page'))
          if (page) visible.push(page)
        })
        enqueue(visible)
      },
      {root, rootMargin: '160px 0px'},
    )
    root.querySelectorAll('[data-page]').forEach((node) => observer.observe(node))
    return () => {
      observer.disconnect()
      queueRef.current = []
    }
  }, [pageCount, mode, pdfRef, jobRef])

  return (
    <div ref={scrollerRef} style={{maxHeight: '52vh', overflow: 'auto'}}>
      <div style={{display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'stretch'}}>
        {clusters.map((pages) => {
          const grouped = pages.length > 1
          return (
            <div
              key={pages.join('-')}
              onClick={(event) => onGroupClick(event, pages)}
              style={{
                display: 'flex',
                gap: 0,
                border: '1px solid #d4d4d4',
                borderRadius: 4,
                background: '#fff',
                overflow: 'hidden',
                cursor: busy ? 'default' : 'pointer',
              }}
            >
              {pages.map((pageNumber) => {
                const on = selectedSet.has(pageNumber)
                return (
                  <div
                    key={pageNumber}
                    data-page={pageNumber}
                    style={{
                      width: grouped ? 92 : 104,
                      display: 'grid',
                      gap: 6,
                      alignContent: 'start',
                      padding: 6,
                      margin: 0,
                      background: on ? '#f3f3f3' : '#fff',
                      userSelect: 'none',
                    }}
                  >
                    <input
                      data-page-check=""
                      type="checkbox"
                      checked={on}
                      aria-label={`${pageNumber}쪽`}
                      onClick={(event) => onPageClick(event, pageNumber)}
                      style={{margin: 0}}
                    />
                    {urls[pageNumber] ? (
                      <img
                        src={urls[pageNumber]}
                        alt=""
                        draggable="false"
                        style={{width: '100%', height: 'auto', display: 'block', background: '#fff'}}
                      />
                    ) : (
                      <span style={{display: 'block', height: 120, background: '#f3f3f3'}} />
                    )}
                    <span style={{fontSize: 12, textAlign: 'center'}}>{pageNumber}</span>
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function SlideImagesInput(props) {
  const client = useClient({apiVersion: '2021-10-21'})
  const fileRef = useRef(null)
  const dropRef = useRef(null)
  const pdfRef = useRef(null)
  const jobRef = useRef(0)
  const busyRef = useRef(false)
  const anchorRef = useRef(1)
  const openPdfRef = useRef(() => {})
  const dropStamp = useRef(0)
  const [message, setMessage] = useState('')
  const [open, setOpen] = useState(false)
  const [docId, setDocId] = useState(0)
  const [fileName, setFileName] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [pageCount, setPageCount] = useState(0)
  const [selected, setSelected] = useState([])
  const [mode, setMode] = useState('cover')
  const [hot, setHot] = useState(false)
  const [dropNote, setDropNote] = useState('')

  function setBusyState(value) {
    busyRef.current = value
    setBusy(value)
  }

  function releasePdf() {
    jobRef.current += 1
    const pdf = pdfRef.current
    pdfRef.current = null
    if (pdf && typeof pdf.destroy === 'function') pdf.destroy()
  }

  function closeDialog() {
    if (busyRef.current) return
    releasePdf()
    setOpen(false)
    setLoading(false)
    setError('')
    setProgress(null)
    setSelected([])
    setPageCount(0)
  }

  async function openPdf(file) {
    if (!file || props.readOnly || busyRef.current) return
    releasePdf()
    const job = jobRef.current
    setFileName(file.name)
    setOpen(true)
    setLoading(true)
    setError('')
    setProgress(null)
    setSelected([])
    setPageCount(0)
    setDocId((value) => value + 1)
    try {
      const pdfjs = await loadPdfjs()
      const data = new Uint8Array(await file.arrayBuffer())
      const pdf = await pdfjs.getDocument({data}).promise
      if (job !== jobRef.current) {
        pdf.destroy()
        return
      }
      pdfRef.current = pdf
      const count = pdf.numPages
      anchorRef.current = null
      setPageCount(count)
      setSelected([])
      setLoading(false)
    } catch (loadError) {
      if (job !== jobRef.current) return
      const password = loadError && loadError.name === 'PasswordException'
      setError(password ? '암호가 있는 PDF는 열 수 없습니다.' : 'PDF를 열지 못했습니다.')
      setLoading(false)
    }
  }

  openPdfRef.current = openPdf

  useEffect(() => registerPdfOpener((file) => openPdfRef.current(file)), [])

  function acceptDrop(event) {
    event.preventDefault()
    event.stopPropagation()
    const now = Date.now()
    if (now - dropStamp.current < 400) return
    dropStamp.current = now
    setHot(false)
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]
    if (!file) return
    if (!isPdfFile(file)) {
      setDropNote('PDF 파일만 넣을 수 있어요')
      return
    }
    setDropNote('')
    openPdfRef.current(file)
  }

  useEffect(() => {
    const node = dropRef.current
    if (!node) return undefined
    function over(event) {
      if (!dragHasFiles(event)) return
      event.preventDefault()
      event.stopPropagation()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    function drop(event) {
      if (!dragHasFiles(event) && !(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length)) return
      acceptDrop(event)
    }
    node.addEventListener('dragover', over, true)
    node.addEventListener('drop', drop, true)
    return () => {
      node.removeEventListener('dragover', over, true)
      node.removeEventListener('drop', drop, true)
    }
  }, [])

  function onFile(event) {
    const input = event.currentTarget
    const file = input.files && input.files[0]
    input.value = ''
    if (!file) return
    setDropNote('')
    openPdf(file)
  }

  function selectRange(fromPage, toPage) {
    const from = Math.min(fromPage, toPage)
    const to = Math.max(fromPage, toPage)
    setSelected((current) => {
      const next = new Set(current)
      for (let page = from; page <= to; page += 1) next.add(page)
      return [...next].sort((a, b) => a - b)
    })
  }

  function onPageClick(event, pageNumber) {
    event.preventDefault()
    event.stopPropagation()
    if (busyRef.current) return
    if (event.shiftKey && anchorRef.current) {
      selectRange(anchorRef.current, pageNumber)
      return
    }
    anchorRef.current = pageNumber
    setSelected((current) =>
      current.includes(pageNumber)
        ? current.filter((page) => page !== pageNumber)
        : [...current, pageNumber].sort((a, b) => a - b),
    )
  }

  function onGroupClick(event, pages) {
    if (busyRef.current) return
    if (event.target.closest && event.target.closest('[data-page-check]')) return
    const hit = event.target.closest && event.target.closest('[data-page]')
    const pageNumber = hit ? Number(hit.getAttribute('data-page')) : pages[0]
    if (event.shiftKey && anchorRef.current) {
      selectRange(anchorRef.current, pageNumber)
      return
    }
    anchorRef.current = pageNumber
    if (pages.length < 2) {
      setSelected((current) =>
        current.includes(pageNumber)
          ? current.filter((page) => page !== pageNumber)
          : [...current, pageNumber].sort((a, b) => a - b),
      )
      return
    }
    setSelected((current) => {
      const next = new Set(current)
      const allOn = pages.every((page) => next.has(page))
      pages.forEach((page) => {
        if (allOn) next.delete(page)
        else next.add(page)
      })
      return [...next].sort((a, b) => a - b)
    })
  }

  const groups = groupPages(selected, mode)
  const progressRatio =
    progress && progress.total ? Math.max(0, Math.min(1, progress.done / progress.total)) : 0

  async function addImages() {
    const pdf = pdfRef.current
    if (!pdf || !selected.length || busyRef.current) return
    setBusyState(true)
    setError('')
    setProgress({done: 0, total: groups.length, label: '변환 중'})
    try {
      const images = await renderSlideBlobs(pdf, selected, mode, {
        onProgress: ({done, count}) => setProgress({done, total: count, label: '변환 중'}),
      })
      const items = []
      const base = fileBase(fileName)
      for (let index = 0; index < images.length; index += 1) {
        const image = images[index]
        setProgress({done: index, total: images.length, label: '올리는 중'})
        const filename = `${base}-p${image.pages.join('-')}.webp`
        const file = new File([image.blob], filename, {type: 'image/webp'})
        const asset = await client.assets.upload('image', file, {
          filename,
          contentType: 'image/webp',
        })
        items.push({
          _key: randomKey(12),
          _type: 'image',
          asset: {_type: 'reference', _ref: asset._id},
        })
        setProgress({done: index + 1, total: images.length, label: '올리는 중'})
      }
      const count = Array.isArray(props.value) ? props.value.length : 0
      props.onChange(count ? insert(items, 'after', [-1]) : set(items))
      setMessage(`${items.length}장을 슬라이드에 넣었습니다. PDF 원본은 저장하지 않았습니다.`)
      setBusyState(false)
      closeDialog()
    } catch (uploadError) {
      setBusyState(false)
      setProgress(null)
      setError('이미지를 만들지 못했습니다. 네트워크와 로그인 상태를 확인해 주세요.')
    }
  }

  return (
    <Stack space={3}>
      <div
        ref={dropRef}
        data-pdf-drop=""
        role="button"
        tabIndex={props.readOnly ? -1 : 0}
        onClick={(event) => {
          if (props.readOnly || event.target === fileRef.current) return
          if (fileRef.current) fileRef.current.click()
        }}
        onKeyDown={(event) => {
          if (props.readOnly) return
          if (event.key !== 'Enter' && event.key !== ' ') return
          event.preventDefault()
          if (fileRef.current) fileRef.current.click()
        }}
        onDragEnter={(event) => {
          if (!dragHasFiles(event) || event.currentTarget.contains(event.relatedTarget)) return
          event.preventDefault()
          event.stopPropagation()
          setHot(true)
        }}
        onDragLeave={(event) => {
          if (event.currentTarget.contains(event.relatedTarget)) return
          setHot(false)
        }}
        onDragOver={(event) => {
          if (!dragHasFiles(event)) return
          event.preventDefault()
          event.stopPropagation()
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
        }}
        onDrop={acceptDrop}
        style={{
          display: 'grid',
          placeItems: 'center',
          width: '100%',
          minHeight: 112,
          padding: '28px 16px',
          boxSizing: 'border-box',
          borderRadius: 6,
          border: hot ? '2px dashed #0a0909' : '2px dashed #c4c4c4',
          background: hot ? '#f3f3f3' : '#fafafa',
          color: '#0a0909',
          cursor: props.readOnly ? 'default' : 'pointer',
          textAlign: 'center',
          lineHeight: 1.5,
        }}
      >
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={onFile} />
        PDF를 여기로 끌어다 놓거나 클릭해서 선택
      </div>
      {dropNote ? <Text size={1}>{dropNote}</Text> : null}
      {message ? <Text size={1}>{message}</Text> : null}
      {props.renderDefault(props)}
      {open ? (
        <Dialog
          id="slide-pdf"
          header="PDF에서 추가"
          width={3}
          zOffset={1000}
          onClose={closeDialog}
          onClickOutside={closeDialog}
        >
          <Box padding={4}>
            <Stack space={4}>
              <Flex align="center" gap={3}>
                <Text size={1} weight="medium">
                  {fileName || 'PDF'}
                  {pageCount ? ` · ${pageCount}쪽` : ''}
                </Text>
                <Button
                  mode="bleed"
                  text="다른 PDF"
                  disabled={busy || loading}
                  onClick={() => fileRef.current && fileRef.current.click()}
                />
              </Flex>
              <Flex gap={2} align="center">
                <Button
                  mode="ghost"
                  text="전체 선택"
                  disabled={busy || !pageCount}
                  onClick={() => {
                    anchorRef.current = 1
                    setSelected(Array.from({length: pageCount}, (_, index) => index + 1))
                  }}
                />
                <Button
                  mode="ghost"
                  text="전체 해제"
                  disabled={busy || !pageCount}
                  onClick={() => setSelected([])}
                />
                <Text size={1}>{selected.length}쪽 선택</Text>
              </Flex>
              <Stack space={3}>
                <Text size={1} weight="medium">
                  펼침면 묶기
                </Text>
                {SPREAD_MODES.map((item) => (
                  <label key={item.value} style={{display: 'flex', gap: 8, alignItems: 'center'}}>
                    <input
                      type="radio"
                      name="slide-pdf-spread"
                      value={item.value}
                      checked={mode === item.value}
                      disabled={busy}
                      onChange={() => setMode(item.value)}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </Stack>
              {loading ? <Text size={1}>PDF를 여는 중…</Text> : null}
              {pageCount ? (
                <ThumbnailPane
                  key={docId}
                  pdfRef={pdfRef}
                  jobRef={jobRef}
                  pageCount={pageCount}
                  selected={selected}
                  mode={mode}
                  busy={busy}
                  onPageClick={onPageClick}
                  onGroupClick={onGroupClick}
                />
              ) : null}
              {selected.length ? (
                <Text size={1}>
                  {selected.length}쪽을 {groups.length}장의 이미지로 넣습니다.
                </Text>
              ) : null}
              {progress ? (
                <Stack space={2}>
                  <Text size={1}>
                    {progress.label} {progress.done} / {progress.total}
                  </Text>
                  <div style={{height: 4, background: '#e6e6e6', borderRadius: 2, overflow: 'hidden'}}>
                    <div style={{width: `${progressRatio * 100}%`, height: '100%', background: '#0a0909'}} />
                  </div>
                </Stack>
              ) : null}
              {error ? <Text size={1}>{error}</Text> : null}
              <Flex justify="flex-end" gap={2}>
                <Button mode="bleed" text="닫기" disabled={busy} onClick={closeDialog} />
                <Button
                  text={busy ? progress?.label || '만드는 중…' : '추가'}
                  disabled={busy || loading || !selected.length}
                  onClick={addImages}
                />
              </Flex>
            </Stack>
          </Box>
        </Dialog>
      ) : null}
    </Stack>
  )
}
