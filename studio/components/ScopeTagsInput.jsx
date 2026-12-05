import {useState} from 'react'
import {Box, Button, Card, Flex, Stack, Text, TextInput} from '@sanity/ui'
import {CloseIcon, DragHandleIcon} from '@sanity/icons'
import {set, unset} from 'sanity'

function optionLabel(option) {
  if (typeof option === 'string') return option
  if (option && typeof option === 'object') return String(option.title || option.value || '')
  return ''
}

function cleanList(value) {
  if (!Array.isArray(value)) return []
  return value.map((item) => String(item).trim()).filter(Boolean)
}

// 태그로 한 항목씩 넣습니다. 목록을 누르거나, 없는 항목은 입력하고 Enter.
// 넣은 태그는 끌어 순서를 바꿉니다.
export function ScopeTagsInput(props) {
  const items = cleanList(props.value)
  const suggestions = cleanList((props.schemaType.options?.list || []).map(optionLabel))
  const readOnly = Boolean(props.readOnly)
  const [draft, setDraft] = useState('')
  const [dragIndex, setDragIndex] = useState(-1)
  const query = draft.trim().toLowerCase()
  const unused = suggestions.filter((item) => !items.includes(item))
  const visible = query ? unused.filter((item) => item.toLowerCase().includes(query)) : unused

  function write(next) {
    const cleaned = cleanList(next)
    props.onChange(cleaned.length ? set(cleaned) : unset())
  }

  function add(raw) {
    const text = String(raw || '').trim()
    if (!text || readOnly || items.includes(text)) return
    write([...items, text])
    setDraft('')
  }

  function move(from, to) {
    if (readOnly || from < 0 || to < 0 || from === to || from >= items.length) return
    const next = items.slice()
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    write(next)
  }

  return (
    <Stack space={3}>
      {items.length ? (
        <Flex gap={2} wrap="wrap">
          {items.map((item, index) => (
            <Card
              key={`${item}-${index}`}
              padding={1}
              radius={2}
              border
              tone="transparent"
              draggable={!readOnly}
              onDragStart={(event) => {
                setDragIndex(index)
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', String(index))
              }}
              onDragOver={(event) => {
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
              }}
              onDrop={(event) => {
                event.preventDefault()
                const from = Number(event.dataTransfer.getData('text/plain'))
                move(Number.isFinite(from) ? from : dragIndex, index)
                setDragIndex(-1)
              }}
              onDragEnd={() => setDragIndex(-1)}
            >
              <Flex align="center" gap={1}>
                {readOnly ? null : <DragHandleIcon />}
                <Box paddingX={1}>
                  <Text size={1}>{item}</Text>
                </Box>
                {readOnly ? null : (
                  <Button
                    icon={CloseIcon}
                    mode="bleed"
                    padding={2}
                    aria-label={`${item} 빼기`}
                    onClick={() => write(items.filter((_, itemIndex) => itemIndex !== index))}
                  />
                )}
              </Flex>
            </Card>
          ))}
        </Flex>
      ) : null}
      {readOnly ? null : (
        <TextInput
          {...props.elementProps}
          value={draft}
          placeholder="없는 항목은 입력하고 Enter"
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            add(draft)
          }}
        />
      )}
      {visible.length ? (
        <Flex gap={2} wrap="wrap">
          {visible.map((item) => (
            <Button
              key={item}
              mode="ghost"
              text={item}
              disabled={readOnly}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => add(item)}
            />
          ))}
        </Flex>
      ) : null}
    </Stack>
  )
}
