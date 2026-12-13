import type { ActionFunctionArgs } from 'react-router'

export default async function saveNote({ params, request }: ActionFunctionArgs) {
  const fields = await request.formData()
  return `已保存 ${params.id}：${fields.get('note')}`
}
