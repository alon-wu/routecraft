# Routecraft 插件项目需求

我需要开发一个 vite 插件叫 Routecraft 这个插件是基于 react-router v8 的数据路由实现目录即路由，就是在开发阶段扫描指定的目录及以下子目录文件，然后按照我定的规则最终生成复合react-router v8 的数据路由结构的路由表。方便开发。这个插件有几个模块，一个就是完成我想要的这个功能的核心模块。一个就是开发工具模块像 vuedevtools 那种的可以实时看文件结构路由结构路由信息这些，当然这个模块只在开发环境运行也可以全局配置关闭不使用。还有一个文档模块主要是当前插件的设计说明，安装和使用指南，就像那些开源项目一样要正规规范。最后一个是 skill 模块，主要是当开发者使用该插件的项目使用ai开发时让ai能明白如何使用。

## react-router 说明

> 以下内容以 v8 版本为依据，插件需要根据规则解析身成标准规范的react路由对象组成路由表。

**注意：该插件不会使用到`element`、`errorElement`、`hydrateFallbackElement`、只会使用到对应的`Component`、`ErrorBoundary`、`HydrateFallback`属性**

### react-router 路由对象属性

> react-router 路由对象的全部属性

| 属性                      | 类型                        | 作用                                |
| ------------------------- | --------------------------- | ----------------------------------- |
| `id`                      | `string`                    | 路由唯一标识                        |
| `path`                    | `string`                    | URL 匹配路径                        |
| `index`                   | `true / false`              | 是否为索引路由                      |
| `children`                | `RouteObject[]`             | 子路由                              |
| `caseSensitive`           | `boolean`                   | 是否区分路径大小写                  |
| `Component`               | `ComponentType`             | 页面组件                            |
| `element`                 | `ReactNode`                 | 页面 React 元素                     |
| `loader`                  | `LoaderFunction \| boolean` | 加载路由数据或标记该路由具有 loader |
| `action`                  | `ActionFunction \| boolean` | 处理数据提交或标记该路由具有 action |
| `middleware`              | `MiddlewareFunction[]`      | 路由中间件                          |
| `ErrorBoundary`           | `ComponentType`             | 错误边界组件                        |
| `errorElement`            | `ReactNode`                 | 错误边界元素                        |
| `HydrateFallback`         | `ComponentType`             | 水合等待组件                        |
| `hydrateFallbackElement`  | `ReactNode`                 | 水合等待元素                        |
| `lazy`                    | `LazyRouteDefinition`       | 懒加载路由实现                      |
| `shouldRevalidate`        | `Function`                  | 控制 loader 是否重新执行            |
| `handle`                  | `any`                       | 自定义路由元信息                    |
| `unstable_validateParams` | `Record<string, RegExp>`    | 参数正则校验                        |

#### 索引路由（IndexRouteObject）

> 索引路由用于匹配父路由的 URL，作为父路由的默认子页面。通过 `index: true` 声明。以下是索引路由（IndexRouteObject）对象的全部属性

| 属性                      | 类型                        | 作用                                |
| ------------------------- | --------------------------- | ----------------------------------- |
| `id`                      | `string`                    | 路由唯一标识                        |
| `index`                   | `true`                      | 声明当前路由为索引路由              |
| `caseSensitive`           | `boolean`                   | 是否区分路径大小写                  |
| `Component`               | `ComponentType`             | 页面组件                            |
| `element`                 | `ReactNode`                 | 页面 React 元素                     |
| `loader`                  | `LoaderFunction \| boolean` | 加载路由数据或标记该路由具有 loader |
| `action`                  | `ActionFunction \| boolean` | 处理数据提交或标记该路由具有 action |
| `middleware`              | `MiddlewareFunction[]`      | 路由中间件                          |
| `ErrorBoundary`           | `ComponentType`             | 错误边界组件                        |
| `errorElement`            | `ReactNode`                 | 错误边界元素                        |
| `HydrateFallback`         | `ComponentType`             | 水合等待组件                        |
| `hydrateFallbackElement`  | `ReactNode`                 | 水合等待元素                        |
| `lazy`                    | `LazyRouteDefinition`       | 懒加载路由实现                      |
| `shouldRevalidate`        | `ShouldRevalidateFunction`  | 控制 loader 是否重新执行            |
| `handle`                  | `any`                       | 自定义路由元信息                    |
| `unstable_validateParams` | `Record<string, RegExp>`    | 参数正则校验                        |

#### 普通路由（NonIndexRouteObject）

> 普通路由用于匹配指定的 URL，可以通过 `path` 定义匹配路径，并通过 `children` 构建嵌套路由。省略 `path` 时，可以作为无路径布局路由使用。以下是普通路由（NonIndexRouteObject）对象的全部属性

| 属性                      | 类型                        | 作用                                 |
| ------------------------- | --------------------------- | ------------------------------------ |
| `id`                      | `string`                    | 路由唯一标识                         |
| `path`                    | `string`                    | URL 匹配路径                         |
| `index`                   | `false`                     | 声明当前路由不是索引路由，也可以省略 |
| `children`                | `RouteObject[]`             | 子路由                               |
| `caseSensitive`           | `boolean`                   | 是否区分路径大小写                   |
| `Component`               | `ComponentType`             | 页面组件                             |
| `element`                 | `ReactNode`                 | 页面 React 元素                      |
| `loader`                  | `LoaderFunction \| boolean` | 加载路由数据或标记该路由具有 loader  |
| `action`                  | `ActionFunction \| boolean` | 处理数据提交或标记该路由具有 action  |
| `middleware`              | `MiddlewareFunction[]`      | 路由中间件                           |
| `ErrorBoundary`           | `ComponentType`             | 错误边界组件                         |
| `errorElement`            | `ReactNode`                 | 错误边界元素                         |
| `HydrateFallback`         | `ComponentType`             | 水合等待组件                         |
| `hydrateFallbackElement`  | `ReactNode`                 | 水合等待元素                         |
| `lazy`                    | `LazyRouteDefinition`       | 懒加载路由实现                       |
| `shouldRevalidate`        | `ShouldRevalidateFunction`  | 控制 loader 是否重新执行             |
| `handle`                  | `any`                       | 自定义路由元信息                     |
| `unstable_validateParams` | `Record<string, RegExp>`    | 参数正则校验                         |





## 核心模块规则设计

### 插件全局配置

1. routesFolder：配置插件要扫描的目录路径，默认是 `/src/routes`，如果默认目录没有或者配置的目录没找到，警告提示插件返回空数组。
2. exclude：配置插件扫描时需要忽略的目录，默认没有，配置例如，`['**/components/**']` 参考vue-router v5 的内置文件路由插件。
3. idGenerator：配置插件的路由id生成器，默认使用插件默认的id生成器。
4. devtools：配置插件的开发工具是否启用，默认启用

### 目录命名规则与路径段映射

**指定扫描目录下的目录命名规则如下表：**

| 目录类型     | 命名形式      | 生成的节点   | 节点的 `path` | 节点index |
| ------------ | ------------- | ------------ | ------------- | --------- |
| 静态目录     | `name/`       | 普通路由节点 | `"name"`      | false     |
| 动态参数目录 | `[param]/`    | 普通路由节点 | `":param"`    | false     |
| 通配目录     | `[...param]/` | 普通路由节点 | `"*"`         | false     |
| 分组目录     | `(group)/`    | 普通路由节点 | 没有`path`    | false     |
| 索引目录     | `index/` 固定 | 索引路由节点 | 没有`path`    | true      |

1. name只允许由 ASCII 字母、数字、下划线、连字符组成，只能由ASCII 字母或下划线开头。
2. param只允许由 ASCII 字母、数字、下划线、连字符组成，只能由ASCII 字母或下划线开头。
3. group只允许由 ASCII 字母、数字、下划线、连字符组成，只能由ASCII 字母开头。

### 目录下文件命名、后缀与属性归属

| 文件名（含大小写）                             | 必需导出     | 生成结果                                     |
| ---------------------------------------------- | ------------ | -------------------------------------------- |
| `page.tsx` 或 `Page.tsx`                       | 默认导出组件 | 对应节点 `Component` 即页面组件              |
| `layout.tsx` 或 `Layout.tsx`                   | 默认导出组件 | 对应节点 `Component` 即布局组件              |
| `errorBoundary.tsx` 或 `ErrorBoundary.tsx`     | 默认导出组件 | 对应节点 `ErrorBoundary`                     |
| `hydrateFallback.tsx` 或 `HydrateFallback.tsx` | 默认导出组件 | 对应节点 `HydrateFallback`                   |
| `loader.ts`                                    | 默认导出函数 | 对应节点 `loader`                            |
| `action.ts`                                    | 默认导出函数 | 对应节点 `action`                            |
| `middleware.ts`                                | 默认导出数组 | 对应节点 `middleware`，保留数组顺序          |
| `route.ts`                                     | 默认导出配置 | 控制和补充本目录最终生成路由对象的信息与模式 |

**注意：扫描器只解析以上列出的文件，其他的忽略**

### 目录文件组建规则以及转换规则

> 以指定的目录为 `/src/routes` 为例，且都是符合规则的目录和文件

1. 如果 routes 目录下只有目录且只有分组目录时 routes 目录将不会生成节点，否则会生成节点，routes 目录下的符合规则文件对应该节点对应的属性，符合规则的目录为该节点的 `children`
2. page 文件不能出现在 分组目录 下
3. page 和 layout 文件不能同时存在同一目录下
4. 通配目录下不能存在子目录
5. 索引目录下不能存在子目录
6. route.ts 文件可以配置属性（都是可选）：`id`、`caseSensitive`、`handle`、`unstable_validateParams`、`shouldRevalidate`、`loader`、`action`、`middleware`、`ErrorBoundary`、`HydrateFallback` 和 `lazyOptions`，`lazyOptions` 对象是配置哪些属性需要使用 lazy 模式，插件最终生成的节点对象就使用lazy模式。
7. 当目录下存在 `loader`、`action`、`middleware`、`ErrorBoundary`、`HydrateFallback` 文件时以文件为准 route.ts 文件重复配置就报错
