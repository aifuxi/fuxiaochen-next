<script setup lang="ts">
import type { PostSummary } from '../lib/posts'

const { heading = 'h2' } = defineProps<{ posts: PostSummary[]; heading?: 'h2' | 'h3' }>()
</script>

<template>
  <ul class="post-list">
    <li v-for="post in posts" :key="post.href" class="post-row">
      <div class="post-heading">
        <component :is="heading" class="post-title">
          <a class="site-link" :href="post.href">{{ post.title }}</a>
        </component>
        <time :datetime="post.publishedAt">{{ post.publishedAt }}</time>
      </div>
      <p>{{ post.summary }}</p>
    </li>
  </ul>
</template>

<style scoped>
.post-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.post-row {
  display: grid;
  gap: 6px;
  padding-block: 14px;
  overflow-wrap: anywhere;
}

.post-row + .post-row {
  border-block-start: 1px solid var(--semi-color-border);
}

.post-heading {
  display: grid;
  gap: 4px 20px;
}

.post-title {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
  line-height: 1.45;
}

.post-heading a {
  color: var(--semi-color-text-0);
}

.post-heading a:is(:hover, :focus-visible) {
  color: var(--semi-color-link);
}

.post-row :is(time, p) {
  color: var(--semi-color-text-1);
}

.post-row time {
  font-size: 0.8125rem;
  font-variant-numeric: tabular-nums;
}

.post-row p {
  margin: 0;
  line-height: 1.65;
}

@media (min-width: 40rem) {
  .post-heading {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
  }
}
</style>
