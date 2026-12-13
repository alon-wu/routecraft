import { Link, Outlet } from 'react-router'
export default function Desk() {
  return <section><p className="eyebrow">desk/layout.tsx · 共享工作台</p><nav><Link to="/desk">概览</Link>　<Link to="/desk/settings">设置</Link></nav>
    <p>切换下方内容时，这行属于父布局，始终保留。</p><Outlet /></section>
}
