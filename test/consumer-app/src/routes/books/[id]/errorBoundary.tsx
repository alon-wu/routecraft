import { isRouteErrorResponse, Link, useRouteError } from 'react-router'
export default function BookError() {
  const error = useRouteError()
  return <><p className="eyebrow">books/[id]/errorBoundary.tsx</p><h1>这本书不存在</h1>
    <p role="alert">加载器返回 {isRouteErrorResponse(error) ? error.status : '未知错误'}，错误被当前路由捕获。</p><Link to="/books/42">返回有效书号 →</Link></>
}
