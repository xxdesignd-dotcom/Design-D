import {defineConfig} from 'sanity'
import {structureTool} from 'sanity/structure'
import {orderableDocumentListDeskItem} from '@sanity/orderable-document-list'
import {schemaTypes} from './schemaTypes'

// 아래 projectId와 dataset은 사이트 폴더의 sanity-config.js와 같게 적으세요.
export default defineConfig({
  name: 'designd',
  title: 'Design:D',
  projectId: 'aecof181',
  dataset: 'production',
  plugins: [
    structureTool({
      // 작품 목록 자체를 첫 화면으로 둡니다. '작품' 폴더를 한 번 더 누르지 않습니다.
      structure: (S, context) =>
        orderableDocumentListDeskItem({
          type: 'project',
          title: '작품',
          id: 'project',
          S,
          context,
        }).child,
    }),
  ],
  schema: {
    types: schemaTypes,
  },
})
