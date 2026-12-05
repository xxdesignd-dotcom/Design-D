import {useEffect, useRef, useState} from 'react'
import {Stack, Text} from '@sanity/ui'
import {set, useClient} from 'sanity'
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {dragHasFiles, isPdfFile} from '../lib/pdfDrop'
import {renderLeafletSides} from '../lib/leafletPdf'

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
    String(name || 'leaflet')
      .replace(/\.pdf$/i, '')
      .replace(/[\\/:*?"<>|]+/g, '-')
      .trim()
      .slice(0, 48) || 'leaflet'
  )
}

function imageValue(assetId) {
  return {
    _type: 'image',
    asset: {_type: 'reference', _ref: assetId},
  }
}

export function LeafletInput(props) {
  const client = useClient({apiVersion: '2021-10-21'})
  const rootRef = useRef(null)
  const dropRef = useRef(null)
  const fileRef = useRef(null)
  const openRef = useRef(null)
  const dropStamp = useRef(0)
  const [hot, setHot] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [status, setStatus] = useState('')

  async function openPdf(file) {
    if (!file || props.readOnly || busy) return
    setBusy(true)
    setNote('')
    setStatus('바깥면 변환 중')
    try {
      const pdfjs = await loadPdfjs()
      const bytes = new Uint8Array(await file.arrayBuffer())
      const sides = await renderLeafletSides(pdfjs, bytes, setStatus)
      const base = fileBase(file.name)
      setStatus('올리는 중')
      const outsideFile = new File([sides.outside.blob], `${base}-outside.webp`, {type: 'image/webp'})
      const insideFile = new File([sides.inside.blob], `${base}-inside.webp`, {type: 'image/webp'})
      const outsideAsset = await client.assets.upload('image', outsideFile, {
        filename: outsideFile.name,
        contentType: 'image/webp',
      })
      const insideAsset = await client.assets.upload('image', insideFile, {
        filename: insideFile.name,
        contentType: 'image/webp',
      })
      props.onChange([
        set(imageValue(outsideAsset._id), ['outsideImage']),
        set(imageValue(insideAsset._id), ['insideImage']),
      ])
      setStatus('')
    } catch (error) {
      const message = error && error.message ? error.message : 'PDF를 이미지로 바꾸지 못했습니다.'
      setNote(message)
      setStatus('')
    } finally {
      setBusy(false)
    }
  }

  openRef.current = openPdf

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
      setNote('PDF 파일만 넣을 수 있어요')
      return
    }
    setNote('')
    openRef.current(file)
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
      if (!dragHasFiles(event) && !(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length)) {
        return
      }
      acceptDrop(event)
    }
    node.addEventListener('dragover', over, true)
    node.addEventListener('drop', drop, true)
    return () => {
      node.removeEventListener('dragover', over, true)
      node.removeEventListener('drop', drop, true)
    }
  }, [])

  useEffect(() => {
    const node = rootRef.current
    if (!node) return undefined
    const zone = node.closest('[role="dialog"]') || node
    function over(event) {
      if (!dragHasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    function drop(event) {
      const onBox = event.target.closest && event.target.closest('[data-pdf-drop]')
      if (onBox) return
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]
      if (!file || !isPdfFile(file)) return
      event.preventDefault()
      event.stopPropagation()
      setHot(false)
      setNote('')
      openRef.current(file)
    }
    zone.addEventListener('dragover', over, true)
    zone.addEventListener('drop', drop, true)
    return () => {
      zone.removeEventListener('dragover', over, true)
      zone.removeEventListener('drop', drop, true)
    }
  }, [])

  return (
    <Stack space={4} ref={rootRef}>
      <Stack space={3}>
        <Text size={1} weight="semibold">
          PDF에서 추가
        </Text>
        <div
          ref={dropRef}
          data-pdf-drop=""
          role="button"
          tabIndex={props.readOnly ? -1 : 0}
          onClick={(event) => {
            if (props.readOnly || busy || event.target === fileRef.current) return
            if (fileRef.current) fileRef.current.click()
          }}
          onKeyDown={(event) => {
            if (props.readOnly || busy) return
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
            cursor: props.readOnly || busy ? 'default' : 'pointer',
            textAlign: 'center',
            lineHeight: 1.5,
          }}
        >
          <div>
            <div>PDF를 여기로 끌어다 놓거나 클릭해서 선택</div>
            <div style={{marginTop: 6, color: '#6b6b6b'}}>
              1쪽은 바깥면, 2쪽은 안쪽면입니다. 재단선 기준으로 잘라 긴 변 3000px WebP로 넣습니다.
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(event) => {
              const input = event.currentTarget
              const file = input.files && input.files[0]
              input.value = ''
              if (!file) return
              setNote('')
              openRef.current(file)
            }}
          />
        </div>
        {status ? <Text size={1}>{status}</Text> : null}
        {note ? <Text size={1}>{note}</Text> : null}
      </Stack>
      {props.renderDefault(props)}
    </Stack>
  )
}
