import { Link } from 'react-router'
import { examples } from '../../examples.js'

export default function Home() {
  return <><p className="eyebrow">互动指南 / 文件系统路由</p><h1>一个目录，如何变成一个页面？</h1>
    <p className="intro">选一个实验，打开它，再对照网址与页面底部的匹配结果。这里运行的是真实插件，不是截图。</p>
    <div className="grid">{examples.map((e, i) => <article key={e.url}><small>{String(i + 1).padStart(2, '0')} / {e.kind}</small>
      <h2>{e.title}</h2><p>{e.expect}</p><code>{e.file}</code><Link to={e.url}>体验 {e.url} →</Link></article>)}</div></>
}
