<script setup lang="ts">
/**
 * @see https://github.com/nuxt-modules/mcp-toolkit/blob/main/apps/docs/app/components/DocsAsideRightBottom.vue
 */
const route = useRoute()

const pageUrl = route.path
const { open } = useAIChat()
</script>

<template>
  <div>
    <B24Button
      icon="i-bx24-outline-ai-stars"
      target="_blank"
      label="Объяснить с AI"
      class="docs-explain-ai"
      color="air-selection"
      size="sm"
      @click="open(`Explain the page ${pageUrl}`, true)"
    />
  </div>
</template>
