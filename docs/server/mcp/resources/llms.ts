export default defineMcpResource({
  enabled: () => useRuntimeConfig().hasLlmsResource,
  name: 'llms',
  uri: 'b24jssdk://docs/llms.txt',
  metadata: { mimeType: 'text/plain' },
  async handler(uri: URL) {
    const text = await $fetch<string>('/llms.txt')
    return { contents: [{ uri: uri.href, mimeType: 'text/plain', text }] }
  }
})
