<script setup lang="ts">
const config = useRuntimeConfig()
const { data: feedback } = await useFetch<{ enabled: boolean, instruction?: string }>(`${config.app.baseURL.replace(/\/$/, '')}/api/feedback-status`, {
  server: false
})
</script>

<template>
  <p v-if="feedback?.enabled && feedback.instruction" class="mt-6">
    {{ feedback.instruction }}
  </p>
</template>
