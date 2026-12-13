import { Link, useParams } from 'react-router'
export default function Files() {
  const rest = useParams()['*']
  return <><p className="eyebrow">files/[...rest]/page.tsx</p><h1>多层文件路径</h1><p>通配参数 <code>params['*']</code> 的实际值：</p>
    <output>{rest}</output><p><Link to="/files/photos/trip">换成照片目录 →</Link></p></>
}
