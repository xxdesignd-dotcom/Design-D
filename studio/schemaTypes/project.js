import {defineArrayMember, defineField, defineType} from 'sanity'
import {orderRankField, orderRankOrdering} from '@sanity/orderable-document-list'
import {DetailMediaInput} from '../components/DetailMediaInput'
import {DetailSlideInput} from '../components/DetailSlideInput'
import {LeafletInput} from '../components/LeafletInput'
import {ScopeTagsInput} from '../components/ScopeTagsInput'
import {SlideImagesInput} from '../components/SlideImagesInput'

// 카드 높이 필드는 만들지 않습니다.
// 사이트는 대표 이미지의 가로·세로(Studio에서 자른 경우 잘린 영역)로 카드 비율을 정합니다.
function singleLine(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '')
    .replace(/\n+/g, ' ')
}

const CATEGORIES = [
  {title: 'Graphic', value: 'Graphic'},
  {title: 'Editorial', value: 'Editorial'},
  {title: 'Illustration', value: 'Illustration'},
  {title: 'Conference', value: 'Conference'},
  {title: 'Occasions', value: 'Occasions'},
  {title: 'Branding', value: 'Branding'},
]

const SCOPE_OPTIONS = [
  '웹 포스터',
  'A3 포스터',
  'A2 포스터',
  '현수막',
  '배너',
  '리플렛',
  '브로셔',
  '자료집',
  '표지',
  '내지 편집',
  '카드뉴스',
  'SNS',
  '로고',
  '브랜드 아이덴티티',
  '키비주얼',
  '일러스트',
  'PPT',
  '굿즈',
]

const detailImage = defineArrayMember({
  name: 'detailImage',
  title: '이미지',
  type: 'image',
  options: {hotspot: true},
})

const detailSlide = defineArrayMember({
  name: 'detailSlide',
  title: '가로 슬라이드',
  type: 'object',
  components: {
    input: DetailSlideInput,
  },
  fields: [
    defineField({
      name: 'gapEnabled',
      title: '이미지 사이 간격 넣기',
      type: 'boolean',
      description: '체크하면 사이트에서 이미지 사이가 12px 벌어집니다. 체크하지 않으면 틈 없이 이어집니다.',
      initialValue: false,
    }),
    defineField({
      name: 'images',
      title: '이미지',
      type: 'array',
      description: '1장 이상. PDF에서 고른 쪽을 이미지로 넣을 수 있습니다. 사이트에서는 같은 높이로 가로로 이어 붙입니다.',
      of: [
        defineArrayMember({
          type: 'image',
          options: {hotspot: true},
        }),
      ],
      components: {
        input: SlideImagesInput,
      },
      validation: (Rule) => Rule.min(1),
    }),
  ],
  preview: {
    select: {
      images: 'images',
      media: 'images.0',
    },
    prepare({images, media}) {
      const count = Array.isArray(images) ? images.length : 0
      return {
        title: `가로 슬라이드 (${count}장)`,
        media,
      }
    },
  },
})

function panelWidth(name, title, initial) {
  return defineField({
    name,
    title,
    type: 'number',
    fieldset: 'panelWidths',
    initialValue: initial,
    validation: (Rule) => Rule.required().positive(),
  })
}

// 지금은 4면 대문접지만 있습니다. foldType 목록에 3단·병풍을 나중에 더합니다.
const detailLeaflet = defineArrayMember({
  name: 'detailLeaflet',
  title: '리플렛(접지)',
  type: 'object',
  components: {
    input: LeafletInput,
  },
  fieldsets: [
    {
      name: 'panelWidths',
      title: '면 폭(mm)',
      description: '안쪽면 왼쪽부터.',
      options: {columns: 4},
    },
  ],
  fields: [
    defineField({
      name: 'foldType',
      title: '접지 종류',
      type: 'string',
      initialValue: 'closedGate',
      options: {
        list: [{title: '4면 대문접지(closed gate)', value: 'closedGate'}],
        layout: 'radio',
      },
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'outsideImage',
      title: '바깥면 이미지',
      type: 'image',
      description: '한 장. 왼쪽부터 면4 뒤, 면3 뒤, 면2 뒤, 면1 뒤.',
      options: {hotspot: true},
    }),
    defineField({
      name: 'insideImage',
      title: '안쪽면 이미지',
      type: 'image',
      description: '한 장. 왼쪽부터 면1, 면2, 면3, 면4.',
      options: {hotspot: true},
    }),
    panelWidth('panelWidth1', '면 1', 148),
    panelWidth('panelWidth2', '면 2', 150),
    panelWidth('panelWidth3', '면 3', 150),
    panelWidth('panelWidth4', '면 4', 148),
  ],
  preview: {
    select: {
      media: 'insideImage',
    },
    prepare({media}) {
      return {
        title: '리플렛 · 대문접지',
        media,
      }
    },
  },
})

export default defineType({
  name: 'project',
  title: '작품',
  type: 'document',
  fields: [
    // 목록에서 끌어다 놓는 순서. 입력 칸에는 보이지 않습니다.
    orderRankField({type: 'project'}),
    defineField({
      name: 'title',
      title: '제목',
      type: 'text',
      rows: 2,
      description: '줄바꿈은 상세 팝업에 그대로 보입니다.',
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'subtitle',
      title: '부제',
      type: 'text',
      rows: 2,
      description: '줄바꿈은 상세 팝업에 그대로 보입니다.',
    }),
    defineField({
      name: 'client',
      title: '클라이언트',
      type: 'string',
    }),
    defineField({
      name: 'year',
      title: '작업년도',
      type: 'number',
      description: '숫자 4자리. 예: 2026',
      validation: (Rule) => Rule.integer().min(1000).max(9999),
    }),
    defineField({
      name: 'categories',
      title: '분야',
      type: 'array',
      of: [{type: 'string'}],
      options: {
        list: CATEGORIES,
        layout: 'grid',
      },
      validation: (Rule) => Rule.unique(),
    }),
    defineField({
      name: 'scope',
      title: '작업 범위',
      type: 'array',
      description: '비워 두어도 됩니다. 목록에서 고르거나, 없는 항목은 입력하고 Enter. 태그를 끌어 순서를 바꿉니다.',
      of: [{type: 'string'}],
      options: {
        layout: 'tags',
        list: SCOPE_OPTIONS.map((value) => ({title: value, value})),
      },
      components: {
        input: ScopeTagsInput,
      },
    }),
    defineField({
      name: 'coverImage',
      title: '대표 이미지',
      type: 'image',
      description: '자르기 네모를 조절하면 사이트 카드도 그 영역과 비율로 보입니다.',
      options: {hotspot: true},
      validation: (Rule) => Rule.required(),
    }),
    defineField({
      name: 'hoverVideo',
      title: '호버 영상',
      type: 'file',
      description:
        '없어도 됩니다. mp4 또는 GIF를 올리면 카드에 마우스를 올렸을 때 재생됩니다. mp4 파일 이름에 once가 있으면 한 번만 재생되고 마지막 장면에서 멈춥니다. 그 외 mp4는 반복됩니다.',
      options: {
        accept: 'video/mp4,.mp4,image/gif,.gif',
      },
    }),
    defineField({
      name: 'description',
      title: '설명',
      type: 'array',
      of: [
        defineArrayMember({
          type: 'block',
          styles: [{title: '본문', value: 'normal'}],
          lists: [],
          marks: {
            decorators: [],
            annotations: [],
          },
        }),
      ],
    }),
    defineField({
      name: 'detailMedia',
      title: '상세 이미지',
      type: 'array',
      description: '비워 두어도 됩니다. 이미지, 가로 슬라이드, 리플렛을 원하는 순서로 섞을 수 있습니다.',
      of: [detailImage, detailSlide, detailLeaflet],
      components: {
        input: DetailMediaInput,
      },
    }),
  ],
  orderings: [orderRankOrdering],
  preview: {
    select: {
      title: 'title',
      client: 'client',
      media: 'coverImage',
    },
    prepare({title, client, media}) {
      return {
        title: singleLine(title),
        subtitle: client || '',
        media,
      }
    },
  },
})
