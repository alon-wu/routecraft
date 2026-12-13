import { Link, Outlet, useLocation, useMatches } from 'react-router'

export default function Layout() {
  const { pathname } = useLocation()
  const matches = useMatches()
  return <>
    <header><div className="shell mast"><Link to="/">RouteCraft <span>/ 路由实验室</span></Link>
      {import.meta.env.MODE === 'pages' && <a href="../">返回使用文档 ↗</a>}</div></header>
    <main className="shell">
      {pathname !== '/' && <nav><Link to="/">← 所有实验</Link></nav>}
      <Outlet />
      <aside aria-label="当前匹配"><strong>路由器实际匹配</strong><p><code>{pathname}</code></p>
        <small>从根布局到当前页面的路由 ID</small><p className="trail">{matches.map(m => m.id).join(' → ')}</p></aside>
    </main>
  </>
}
