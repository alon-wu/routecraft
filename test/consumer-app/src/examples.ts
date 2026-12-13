export const examples = [
  { title: '固定地址', url: '/about', file: 'about/page.tsx', expect: '目录名 about 原样变成网址。', kind: '静态段' },
  { title: '一本书，两种编号', url: '/books/42', file: 'books/[id]/page.tsx', expect: '切换书号会重新取数；写一条笔记，再点保存。', kind: '动态段 · 数据读写' },
  { title: '工作台默认页', url: '/desk', file: 'desk/index/page.tsx', expect: '不输入子路径也能看到概览；切到设置，共享布局仍在。', kind: '嵌套布局 · 索引' },
  { title: '共享登录布局', url: '/login', file: '(account)/login/page.tsx', expect: '看到账号区布局，但网址没有 account 这一段。', kind: '无路径分组' },
  { title: '多层文件路径', url: '/files/notes/2026/plan', file: 'files/[...rest]/page.tsx', expect: '一个通配节点会读到 notes/2026/plan，而不仅是 plan。', kind: '通配段' },
  { title: '找不到的书', url: '/books/missing', file: 'books/[id]/errorBoundary.tsx', expect: '加载失败后，详情页被错误边界替换，外层导航仍可用。', kind: '错误边界' },
  { title: '拼错的网址', url: '/not-a-page', file: '[...unknown]/page.tsx', expect: '所有具体路由都未命中时，进入应用自己的未找到页面。', kind: '匹配优先级' },
]
