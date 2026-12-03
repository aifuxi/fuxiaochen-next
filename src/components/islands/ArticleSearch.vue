<script setup lang="ts">
/* global DOMParser, HTMLElement, window */
import '@aifuxi/semi-theme-default/icon-button.css'
import '@aifuxi/semi-theme-default/input.css'
import '@aifuxi/semi-theme-default/modal.css'
import '@aifuxi/semi-theme-default/shared/foundation-portal-portal.css'
import IconSearch from '@aifuxi/semi-icons-vue/icons/IconSearch'
import { Button } from '@aifuxi/semi-ui-vue/button'
import { Highlight } from '@aifuxi/semi-ui-vue/highlight'
import { Input } from '@aifuxi/semi-ui-vue/input'
import { Modal } from '@aifuxi/semi-ui-vue/modal'
import { computed, ref, useId, watch } from 'vue'
import PageEmpty from '../PageEmpty.vue'

interface SearchResult {
  url: string
  excerpt: string
  meta: { title: string }
}

interface ExcerptPart {
  text: string
  highlighted: boolean
}

interface Pagefind {
  search(term: string): Promise<{ results: Array<{ data(): Promise<SearchResult> }> }>
}

interface SearchEmptyFeedback {
  title: string
  description?: string
  illustration?: 'no-results'
}

defineOptions({ inheritAttrs: false })

const { hasPosts } = defineProps<{ hasPosts: boolean }>()
const searchButton = ref<InstanceType<typeof Button> | null>(null)
const visible = ref(false)
const query = ref('')
const keyword = computed(() => query.value.trim())
const titleSearchWords = computed(() => keyword.value.match(/[\p{L}\p{N}]+/gu) ?? [])
const matches = ref<{ url: string; title: string; excerpt: ExcerptPart[] }[]>([])
const maxResults = 12
const feedback = ref<string | SearchEmptyFeedback>()
const resultId = useId()
const pagefindPath = '/pagefind/pagefind.js'

function openSearch() {
  query.value = ''
  visible.value = true
}

function excerptParts(parser: DOMParser, excerpt: string, title: string): ExcerptPart[] {
  const { body } = parser.parseFromString(excerpt, 'text/html')
  const text = body.textContent ?? ''
  const summary = text.startsWith(title) ? text.slice(title.length).replace(/^[.。\s]+/u, '') : text
  let skip = text.length - summary.length

  // 只读取文本和 Pagefind 标出的命中范围，由 Vue 生成高亮元素。
  return Array.from(body.childNodes, (node) => {
    const content = node.textContent ?? ''
    const part = { text: content.slice(skip), highlighted: node.nodeName === 'MARK' }
    skip = Math.max(0, skip - content.length)
    return part
  }).filter(({ text: content }) => content.length > 0)
}

watch(
  visible,
  (open, _, onCleanup) => {
    if (!open) {
      return
    }

    const trigger: HTMLElement | undefined = searchButton.value?.$el
    const background = trigger?.closest<HTMLElement>('.site-layout')

    if (background) {
      // Semi Modal 挂载到 body，背景区域可独立退出焦点顺序。
      background.inert = true

      onCleanup(() => {
        background.inert = false
      })
    }
  },
  { flush: 'sync' },
)

watch([visible, keyword], ([open, term], _, onCleanup) => {
  matches.value = []
  feedback.value = undefined
  if (!open) {
    return
  }

  if (!hasPosts || import.meta.env.DEV || !term) {
    feedback.value = !hasPosts
      ? { title: '暂无已发布文章' }
      : import.meta.env.DEV
        ? '全文搜索可在构建预览中使用。'
        : { title: '输入关键词', description: '搜索文章标题或正文。' }

    return
  }

  let cancelled = false

  const timer = window.setTimeout(async () => {
    try {
      const pagefind: Pagefind = await import(/* @vite-ignore */ pagefindPath)
      const { results } = await pagefind.search(term)

      if (cancelled) {
        return
      }

      const data = await Promise.all(results.slice(0, maxResults).map((result) => result.data()))

      if (cancelled) {
        return
      }

      const parser = new DOMParser()

      matches.value = data.map(({ url, meta: { title }, excerpt }) => ({
        url,
        title,
        excerpt: excerptParts(parser, excerpt, title),
      }))

      feedback.value = results.length
        ? `找到 ${results.length} 篇文章。${results.length > maxResults ? `显示前 ${maxResults} 篇。` : ''}`
        : { title: '未找到文章', description: '试试其他关键词。', illustration: 'no-results' }
    } catch {
      if (!cancelled) {
        feedback.value = '搜索暂时不可用，请稍后重试。'
      }
    }
  }, 200)

  onCleanup(() => {
    cancelled = true
    window.clearTimeout(timer)
  })
})

function restoreSearchFocus() {
  searchButton.value?.$el.focus()
}
</script>

<template>
  <form v-bind="$attrs" action="/blog/" @submit.prevent="openSearch">
    <Button
      ref="searchButton"
      class="search-trigger"
      content-class="search-trigger-content"
      html-type="submit"
      type="tertiary"
      theme="borderless"
      aria-label="搜索文章"
      aria-haspopup="dialog"
    >
      <IconSearch aria-hidden="true" />
      <span class="search-trigger-label">搜索</span>
    </Button>
  </form>
  <Modal
    v-model:visible="visible"
    title="搜索文章"
    modal-content-class="article-search-panel"
    width="min(540px, calc(100% - 32px))"
    ok-text="关闭"
    :ok-button-props="{ 'aria-label': '关闭' }"
    :has-cancel="false"
    :closable="false"
    :close-on-esc="true"
    :mask-closable="false"
    :motion="false"
    :after-close="restoreSearchFocus"
    @ok="visible = false"
  >
    <Input
      v-model:value="query"
      aria-label="搜索关键词"
      placeholder="文章标题或正文"
      auto-focus
      composition
    />
    <div class="search-feedback" role="status">
      <PageEmpty v-if="typeof feedback === 'object'" v-bind="feedback" compact heading="p" />
      <p v-else-if="feedback">{{ feedback }}</p>
    </div>
    <ul v-if="matches.length" class="search-results" role="list" aria-label="搜索结果">
      <li v-for="(post, index) in matches" :key="post.url">
        <a class="search-result" :href="post.url" :aria-labelledby="`${resultId}-${index}`">
          <span :id="`${resultId}-${index}`" class="search-result-title">
            <Highlight :source-string="post.title" :search-words="titleSearchWords" />
          </span>
          <span v-if="post.excerpt.length" class="search-result-excerpt">
            <component
              :is="part.highlighted ? 'mark' : 'span'"
              v-for="(part, partIndex) in post.excerpt"
              :key="partIndex"
              >{{ part.text }}</component
            >
          </span>
        </a>
      </li>
    </ul>
  </Modal>
</template>

<style scoped>
.search-trigger {
  min-inline-size: 40px;
  min-block-size: 40px;
  border-radius: var(--blog-radius-control);
}

.search-trigger :deep(.search-trigger-content) {
  gap: 8px;
}

.search-trigger :deep(.semi-icon) {
  font-size: 18px;
}

@media (max-width: 32rem) {
  .search-trigger {
    padding-inline: 0;
  }

  .search-trigger-label {
    display: none;
  }
}

:global(.article-search-panel) {
  --semi-border-radius-large: var(--blog-radius-surface);
  --semi-border-radius-small: var(--blog-radius-control);
}

.search-feedback {
  margin-block-start: 12px;
}

.search-feedback > p {
  margin: 0;
  color: var(--semi-color-text-1);
}

.search-results {
  max-block-size: min(20rem, 40dvh);
  overflow: auto;
  overscroll-behavior: contain;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  border-block-start: 1px solid var(--semi-color-border);
}

.search-results li + li {
  border-block-start: 1px solid var(--semi-color-border);
}

.search-result {
  display: grid;
  gap: 4px;
  padding: 12px;
  border-radius: var(--blog-radius-control);
  color: var(--semi-color-text-0);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.search-result:is(:hover, :focus-visible) {
  background: var(--semi-color-fill-0);
}

.search-result:focus-visible {
  outline: 2px solid var(--semi-color-focus-border);
  outline-offset: -2px;
}

.search-result-title {
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.45;
}

.search-result:is(:hover, :focus-visible) .search-result-title {
  color: var(--semi-color-link);
}

.search-result-excerpt {
  color: var(--semi-color-text-1);
  font-size: 0.875rem;
  line-height: 1.6;
}

.search-result :deep(mark) {
  color: var(--semi-color-highlight);
  background-color: var(--semi-color-highlight-bg);
  font-weight: 600;
}
</style>
