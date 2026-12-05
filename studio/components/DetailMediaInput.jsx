import {useRef, useState} from 'react'
import {Button, Stack, Text} from '@sanity/ui'
import {UploadIcon} from '@sanity/icons'
import {insert, set, useClient} from 'sanity'
import {randomKey} from '@sanity/util/content'

// 여러 장을 한 번에 고르면, 각각 독립된 "이미지" 항목으로 배열 뒤에 붙입니다.
export function DetailMediaInput(props) {
  const client = useClient({apiVersion: '2021-10-21'})
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function onFiles(event) {
    const input = event.currentTarget
    const files = Array.from(input.files || [])
    input.value = ''
    if (!files.length || props.readOnly) return

    setBusy(true)
    setMessage('')
    try {
      const items = []
      for (const file of files) {
        const asset = await client.assets.upload('image', file, {filename: file.name})
        items.push({
          _key: randomKey(12),
          _type: 'detailImage',
          asset: {_type: 'reference', _ref: asset._id},
        })
      }
      const count = Array.isArray(props.value) ? props.value.length : 0
      props.onChange(count ? insert(items, 'after', [-1]) : set(items))
      setMessage(`${items.length}장을 각각 이미지 항목으로 넣었습니다.`)
    } catch (error) {
      setMessage('이미지를 올리지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Stack space={3}>
      <div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={onFiles}
        />
        <Button
          icon={UploadIcon}
          mode="ghost"
          text={busy ? '올리는 중…' : '이미지 여러 장 추가'}
          disabled={busy || props.readOnly}
          onClick={() => fileRef.current && fileRef.current.click()}
        />
      </div>
      {message ? <Text size={1}>{message}</Text> : null}
      {props.renderDefault(props)}
    </Stack>
  )
}
