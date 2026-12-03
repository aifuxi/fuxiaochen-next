// @ts-check
import { env } from 'node:process'
import { satteri } from '@astrojs/markdown-satteri'
import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
import vue from '@astrojs/vue'
import { defineConfig } from 'astro/config'
import satteriCallouts from 'satteri-callouts'
import mermaid from './integrations/mermaid.mjs'
import pagefind from './integrations/pagefind.mjs'

// https://astro.build/config
export default defineConfig({
  site: env.SITE_URL ?? 'https://fuxiaochen.com',
  integrations: [vue(), mdx(), sitemap(), pagefind()],
  markdown: {
    processor: satteri({ hastPlugins: [mermaid, satteriCallouts({ theme: 'github' })] }),
    syntaxHighlight: { type: 'shiki', excludeLangs: ['mermaid'] },
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark' },
      defaultColor: 'dark',
      transformers: [
        {
          name: 'article-code-toolbar',
          root(root) {
            const pre = root.children[0]
            if (pre?.type !== 'element' || pre.tagName !== 'pre') {
              return
            }

            const language = pre.properties.dataLanguage

            root.children[0] = {
              type: 'element',
              tagName: 'div',
              properties: { className: ['article-code-block'] },
              children: [
                {
                  type: 'element',
                  tagName: 'div',
                  properties: { className: ['article-code-toolbar'] },
                  children: [
                    {
                      type: 'element',
                      tagName: 'span',
                      properties: {},
                      children: [
                        {
                          type: 'text',
                          value:
                            typeof language === 'string' && language !== 'plaintext'
                              ? language
                              : '纯文本',
                        },
                      ],
                    },
                  ],
                },
                pre,
              ],
            }
          },
        },
      ],
    },
  },
  server: ({ command }) => (command === 'dev' ? { port: 27797 } : {}),
  vite: {
    css: {
      postcss: {
        plugins: [
          {
            postcssPlugin: 'callout-system-theme',
            Once(root) {
              const file = root.source?.input.file?.replaceAll('\\', '/')
              if (!file?.endsWith('/satteri-callouts/dist/themes/github/index.css')) {
                return
              }

              // 用正文列宽约束预设容器，并让暗色选择器跟随博客主题。
              root.walkRules('.callout', (rule) => {
                rule.append({ prop: 'box-sizing', value: 'border-box' })
              })

              root.walkRules(/^\.dark \.callout(?:-title)?$/, (rule) => {
                const selector = rule.selector.slice('.dark '.length)

                rule.selector = `:root[data-theme='dark'] ${selector}`

                root.append({
                  name: 'media',
                  params: '(prefers-color-scheme: dark)',
                  nodes: [rule.clone({ selector: `:root:not([data-theme]) ${selector}` })],
                })
              })
            },
          },
          {
            postcssPlugin: 'semi-system-theme',
            Once(root) {
              const file = root.source?.input.file?.replaceAll('\\', '/')
              if (!file?.endsWith('/@aifuxi/semi-theme-default/dist/base.css')) {
                return
              }

              // 让禁用脚本时的系统暗色生效，同时保留 Modern 主题的圆角覆盖。
              const nodes = root.nodes.flatMap((node) =>
                node.type === 'rule' && node.selectors.includes('body[theme-mode=dark]')
                  ? [node.clone({ selector: ':where(:root:not([data-theme])) body' })]
                  : [],
              )

              if (!nodes.length) {
                throw root.error('Semi 默认主题中缺少深色规则。')
              }

              root.append({ name: 'media', params: '(prefers-color-scheme: dark)', nodes })
            },
          },
        ],
      },
    },
    server: { strictPort: true },
  },
})
