---
name: blog-cover
description: 为 fuxiaochen-next 博客生成或替换文章封面。沿用 Debian 12 SSH 封面的横向编辑插画风格，并将 WebP 与 Markdown 文章的 cover 元数据关联。适用于文章封面、头图和封面风格统一。
---

# 博客文章封面

以 [Debian 12 SSH 封面](../../../src/content/posts/images/debian-12-ssh-editorial.webp) 为风格参考。读目标文章的标题、摘要和相关正文，选一个能概括文章主题的画面。用内置 ImageGen 为每篇文章生成一张图，将 SSH 封面作为风格参考传入。两篇文章即使主题相近，也应按各自内容选择图形。

## 视觉约定

- 16:9 横幅，极浅的冷灰紫背景，两侧留出裁切余量。标题和插画在画面中部横向排列，保持宽松留白。
- 左侧用近黑的粗体无衬线短标题，下方可用较小字号补充主题。标题文字在生成指令中逐字指定，缩小预览时也应清晰。完整文章标题由博客页面展示。
- 右侧用一组简洁的扁平线描图形表达主题。深色圆角轮廓配克制的紫色连线、节点或少量填色。根据文章内容决定对象与关系，细节以缩小后能辨认为准。

生成时可用这段提示词，替换方括号中的内容。

```text
Create a new 16:9 editorial technical blog cover using the attached SSH cover as a style reference. Use its pale lavender-gray canvas, near-black heavy sans-serif type on the left, and rounded black outline illustration with restrained violet accents on the right. Center both groups vertically and leave generous margins. Render exactly “[短标题]” and “[可选副标题]”. Depict [文章主题对应的对象或关系]. Keep details readable at thumbnail size. Exclude decorative text, watermarks, and gradients on the lettering.
```

## 保存和核验

1. 检查图中文字、主体、留白和缩小后的辨识度。关系图应与文章描述一致。用于项目的定稿按现有封面规格导出为 `1600 × 900` WebP，存到 `src/content/posts/images/`。
2. 在对应 Markdown 的 `cover.image` 写相对路径，并在 `cover.alt` 用中文描述最终图像。替换已有封面时沿用原路径，先生成并检查新图，再更新文件和替代文本。
3. 通过 `mise run build` 验证文章页面和分享元数据引用新封面。按项目约定运行 `mise run check`。
