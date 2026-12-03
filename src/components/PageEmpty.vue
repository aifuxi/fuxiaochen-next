<script setup lang="ts">
import '@aifuxi/semi-theme-default/empty.css'
import IllustrationNoContent from '@aifuxi/semi-illustrations-vue/illustrations/IllustrationNoContent'
import IllustrationNoContentDark from '@aifuxi/semi-illustrations-vue/illustrations/IllustrationNoContentDark'
import IllustrationNoResult from '@aifuxi/semi-illustrations-vue/illustrations/IllustrationNoResult'
import IllustrationNoResultDark from '@aifuxi/semi-illustrations-vue/illustrations/IllustrationNoResultDark'
import IllustrationNotFound from '@aifuxi/semi-illustrations-vue/illustrations/IllustrationNotFound'
import IllustrationNotFoundDark from '@aifuxi/semi-illustrations-vue/illustrations/IllustrationNotFoundDark'
import { Empty } from '@aifuxi/semi-ui-vue/empty'

const {
  heading = 'h2',
  illustration = 'no-content',
  compact = false,
} = defineProps<{
  title: string
  description?: string
  heading?: 'h1' | 'h2' | 'p'
  illustration?: 'no-content' | 'no-results' | 'not-found'
  compact?: boolean
}>()

const illustrations = {
  'no-content': { light: IllustrationNoContent, dark: IllustrationNoContentDark },
  'no-results': { light: IllustrationNoResult, dark: IllustrationNoResultDark },
  'not-found': { light: IllustrationNotFound, dark: IllustrationNotFoundDark },
}
</script>

<template>
  <Empty class="page-empty" :class="{ 'page-empty-compact': compact }">
    <template #image>
      <span class="empty-illustration" aria-hidden="true">
        <component :is="illustrations[illustration].light" class="empty-light" />
        <component :is="illustrations[illustration].dark" class="empty-dark" />
      </span>
    </template>
    <template #description>
      <component :is="heading" class="empty-heading">{{ title }}</component>
      <p v-if="description" class="empty-description">{{ description }}</p>
    </template>
    <div v-if="$slots.default" class="empty-actions">
      <slot />
    </div>
  </Empty>
</template>

<style scoped>
.page-empty {
  padding: clamp(24px, 6vw, 56px) 16px;
}

.empty-illustration {
  display: block;
  inline-size: 150px;
  max-inline-size: 100%;
  aspect-ratio: 1;
}

.empty-illustration :deep(svg) {
  display: block;
  inline-size: 100%;
  block-size: 100%;
}

.empty-illustration :deep(.empty-light) {
  display: var(--blog-light-illustration-display, block);
}

.empty-illustration :deep(.empty-dark) {
  display: var(--blog-dark-illustration-display, none);
}

.empty-heading {
  margin: 0;
  color: var(--semi-color-text-0);
  font-size: 1.25rem;
  line-height: 1.4;
}

h1.empty-heading {
  font-size: 1.75rem;
}

.empty-description {
  margin: 8px 0 0;
  line-height: 1.65;
}

.empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px 16px;
}

.page-empty-compact {
  padding: 16px 12px;
}

.page-empty-compact :deep(.semi-empty-content) {
  margin-block-start: 12px;
}

.page-empty-compact .empty-illustration {
  inline-size: 96px;
}

.page-empty-compact .empty-heading {
  font-size: 1rem;
  font-weight: 600;
}
</style>
