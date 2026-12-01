// @ts-check
import { Buffer } from 'node:buffer'
import { createMermaidRenderer } from 'mermaid-isomorphic'
import { defineHastPlugin } from 'satteri'

const renderDiagrams = createMermaidRenderer()
const themes = ['light', 'dark']

export default defineHastPlugin({
  name: 'article-mermaid',
  element: {
    filter: ['pre'],
    async visit(node, context) {
      const code = node.children[0]
      if (
        code?.type !== 'element' ||
        code.tagName !== 'code' ||
        !Array.isArray(code.properties.className) ||
        !code.properties.className.includes('language-mermaid')
      ) {
        return
      }

      const diagram = context.textContent(code)

      const images = await Promise.all(
        themes.map(async (theme) => {
          const [result] = await renderDiagrams([diagram], {
            mermaidConfig: {
              theme: theme === 'dark' ? 'dark' : 'neutral',
              securityLevel: 'strict',
              htmlLabels: false,
              fontFamily:
                'system-ui, "PingFang SC", "Noto Sans CJK SC", "WenQuanYi Zen Hei", sans-serif',
              flowchart: {
                nodeSpacing: 18,
                rankSpacing: 24,
                padding: 8,
                useMaxWidth: false,
              },
            },
          })

          if (result.status === 'rejected') {
            throw new Error(`无法渲染 Mermaid 图表（${context.fileURL?.pathname ?? theme}）`, {
              cause: result.reason,
            })
          }

          const { svg, title, description, width, height } = result.value
          return {
            type: /** @type {const} */ ('element'),
            tagName: 'img',
            properties: {
              className: [`article-diagram-${theme}`],
              src: `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`,
              alt: description || title || 'Mermaid 图表',
              width: Math.ceil(width),
              height: Math.ceil(height),
            },
            children: [],
          }
        }),
      )

      return {
        type: 'element',
        tagName: 'figure',
        properties: { className: ['article-diagram'], 'data-pagefind-ignore': 'all' },
        children: images,
      }
    },
  },
})
