# 设计规范

## 页面布局

- 全站页头在主题切换旁提供文章搜索。宽屏显示图标和文字，窄屏显示图标。
- 首页开头提供站点简介。宽屏主列放近期文章和开源项目，侧列放主题索引和作者简介。窄屏按主列、侧列的顺序单列阅读。区块用标题、留白和细分隔线分组。
- 博客列表以标题为主，摘要用于判断内容是否相关，日期使用等宽数字。文章详情使用文档式阅读布局，宽屏用竖线划分侧栏目录，窄屏在正文前提供默认收起的目录。
- 主题、项目和友链使用列表式布局，以分隔线组织条目。标签以带 `#` 的文本链接呈现。关于页集中展示作者信息。

## 主题和排版

颜色优先映射到 Semi Token。博客布局与排版参数集中定义，作为首版起点。

| 语义 Token                                               | 基线                                          |
| -------------------------------------------------------- | --------------------------------------------- |
| `--blog-bg`、`--blog-surface`                            | `--semi-color-bg-0`、`--semi-color-bg-1`      |
| `--blog-text`、`--blog-text-secondary`                   | `--semi-color-text-0`、`--semi-color-text-1`  |
| `--blog-border`、`--blog-accent`                         | `--semi-color-border`、`--semi-color-primary` |
| `--blog-content-width`、`--blog-container-width`         | 正文最大 `760px`，全站容器最大 `1120px`       |
| `--blog-header-height`、`--blog-sidebar-width`           | 页头 `64px`，宽屏目录栏 `240px`               |
| `--blog-article-font-size`、`--blog-article-line-height` | `16px`，`1.85`                                |
| `--blog-radius-control`                                  | `--semi-border-radius-extra-small`（`4px`）   |
| `--blog-radius-surface`                                  | `--semi-border-radius-small`（`8px`）         |

公开页面使用 Semi 默认主题的基础样式，并统一加载 Modern 主题覆盖圆角 Token。首屏按用户选择或系统偏好呈现浅色或深色，禁用 JavaScript 时由 CSS 跟随系统。验证两种模式下的正文、链接、代码块、图片和焦点状态。代码高亮采用 Shiki，并配置两种主题。

首页使用 Astro、原生 CSS 和 Semi Typography。站内搜索使用 Semi 的 Button、Input 和 Modal。

圆角用于勾勒有明确边界的元素。按钮、输入框和菜单选项使用控件圆角，独立弹层和代码块使用容器圆角。目录、空态、导航文字和普通内容区沿用页面底色，以分隔线或留白组织。内联代码和小尺寸头像可使用 Semi 的最小圆角。

## 组件与资源

| 场景                                     | 选择                             |
| ---------------------------------------- | -------------------------------- |
| 页面结构、文章正文、静态链接             | 语义化 HTML 和 Astro 组件        |
| 搜索弹窗、移动菜单、按钮、标签、图片预览 | 按场景选择 Semi UI Vue 公开组件  |
| 导航和文章元信息                         | `@aifuxi/semi-icons-vue`         |
| 分类、技术栈、项目入口                   | `@aifuxi/semi-icons-lab-vue`     |
| 空态插画                                 | `@aifuxi/semi-illustrations-vue` |

- 当图标有助于区分主题、识别入口或理解操作时使用，并保留文字标签。例如为主题入口选择与主题相关的图标，为指向 GitHub 的「查看源码」配 GitHub 图标。
- 整页空态和 404 优先使用 Semi UI Vue 的 `Empty` 搭配与状态相符的 Semi 插画。简明说明当前状态，有恢复路径时在提示旁提供下一步操作，例如从 404 返回首页或浏览文章。
- 插画的默认显示尺寸为 `150px`，特殊场景的尺寸另行确定。
- 局部空态按可用空间使用简短文字或紧凑的 `Empty`。搜索无结果时，在输入框附近提示读者尝试其他关键词。

静态图标与插画优先由服务端输出 SVG，按需导入并为插画预留尺寸。装饰图标用 `aria-hidden="true"`，功能图标有可访问名称。键盘可以操作菜单、搜索和主题切换，弹窗关闭后焦点回到触发控件。
