// 이미 저장해 둔 순서 숫자(sortOrder)로, 끌어다 놓기 순서(orderRank)를 처음 한 번 채웁니다.
// 이미 orderRank가 있는 작품이 있으면 아무것도 바꾸지 않습니다.
//
// studio 폴더에서:
// npx sanity exec scripts/seed-order-rank.js --with-user-token

import {getCliClient} from 'sanity/cli'
import {LexoRank} from 'lexorank'

const client = getCliClient({apiVersion: '2021-10-21'})

const docs = await client.fetch(
  `*[_type == "project"]{_id, sortOrder, orderRank}`,
)

const groups = new Map()
for (const doc of docs) {
  const id = String(doc._id).replace(/^drafts\./, '')
  const current = groups.get(id) || {
    id,
    sortOrder: Number.POSITIVE_INFINITY,
    ids: [],
    hasRank: false,
  }
  current.ids.push(doc._id)
  if (typeof doc.sortOrder === 'number' && doc.sortOrder < current.sortOrder) {
    current.sortOrder = doc.sortOrder
  }
  if (typeof doc.orderRank === 'string' && doc.orderRank) current.hasRank = true
  groups.set(id, current)
}

if ([...groups.values()].some((group) => group.hasRank)) {
  console.log('이미 끌어다 놓기 순서가 있는 작품이 있어, 기존 순서를 그대로 두었습니다.')
  process.exit(0)
}

const ordered = [...groups.values()].sort((a, b) => a.sortOrder - b.sortOrder)
let rank = LexoRank.min()
let transaction = client.transaction()
let count = 0

for (const group of ordered) {
  rank = rank.genNext().genNext()
  const value = rank.toString()
  for (const id of group.ids) {
    transaction = transaction.patch(id, {set: {orderRank: value}})
    count += 1
  }
}

if (!count) {
  console.log('순서를 채울 작품이 없습니다.')
  process.exit(0)
}

await transaction.commit()
console.log(`순서 숫자 기준으로 ${ordered.length}개 작품의 목록 순서를 저장했습니다.`)
