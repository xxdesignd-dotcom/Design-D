import {useEffect, useRef, useState} from 'react'
import {Stack, Text} from '@sanity/ui'
import {dragHasFiles, isPdfFile, openDroppedPdf} from '../lib/pdfDrop'

// 가로 슬라이드 편집 창 전체에 PDF를 끌어다 놓을 수 있게 합니다.
export function DetailSlideInput(props) {
  const rootRef = useRef(null)
  const zoneRef = useRef(null)
  const [hot, setHot] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    const node = rootRef.current
    if (!node) return undefined
    const zone = node.closest('[role="dialog"]') || node
    zoneRef.current = zone
    const previous = zone.style.boxShadow

    function enter(event) {
      if (!dragHasFiles(event) || zone.contains(event.relatedTarget)) return
      setHot(true)
    }

    function leave(event) {
      if (zone.contains(event.relatedTarget)) return
      setHot(false)
    }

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
      openDroppedPdf(file)
    }

    zone.addEventListener('dragenter', enter)
    zone.addEventListener('dragleave', leave)
    zone.addEventListener('dragover', over, true)
    zone.addEventListener('drop', drop, true)
    return () => {
      zone.removeEventListener('dragenter', enter)
      zone.removeEventListener('dragleave', leave)
      zone.removeEventListener('dragover', over, true)
      zone.removeEventListener('drop', drop, true)
      zone.style.boxShadow = previous
    }
  }, [])

  useEffect(() => {
    const zone = zoneRef.current
    if (!zone) return
    zone.style.boxShadow = hot ? 'inset 0 0 0 2px #0a0909' : ''
  }, [hot])

  return (
    <Stack space={3} ref={rootRef}>
      {note ? <Text size={1}>{note}</Text> : null}
      {props.renderDefault(props)}
    </Stack>
  )
}
