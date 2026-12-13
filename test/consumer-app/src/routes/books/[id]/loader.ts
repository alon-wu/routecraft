import type { LoaderFunctionArgs } from 'react-router'

export default function loadBook({ params }: LoaderFunctionArgs) {
  if (params.id === 'missing') throw new Response('找不到这本书', { status: 404 })
  return { title: `书籍 ${params.id}` }
}
