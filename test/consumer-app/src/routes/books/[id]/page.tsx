import { Form, Link, useActionData, useLoaderData } from 'react-router'
import type loadBook from './loader.js'
import type saveNote from './action.js'

export default function Book() {
  const { title } = useLoaderData<typeof loadBook>()
  const saved = useActionData<typeof saveNote>()
  return <>
    <p className="eyebrow">books/[id]/page.tsx · 动态段</p><h1>{title}</h1>
    <p>标题来自 lazy loader 读取的网址参数。<Link to="/books/7">换到书籍 7</Link> 或 <Link to="/books/42">换到书籍 42</Link>，观察标题和网址一起改变。</p>
    <h2>试试 action</h2><p>写一条笔记并保存，下方会显示当前书号和提交的文字。笔记不会上传或持久保存。</p>
    <Form method="post">
      <label>读书笔记 <input name="note" required /></label>
      <button type="submit">保存</button>
    </Form>
    <p role="status">{saved}</p>
  </>
}
