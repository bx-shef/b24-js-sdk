import { defineMarkdownComponent } from '@comark/vue'
import darkTheme from '@shikijs/themes/github-dark-high-contrast'
import highlight from '@comark/vue/plugins/highlight'

export default defineMarkdownComponent({
  name: 'ChatComark',
  plugins: [
    // У блока кода B24 UI тёмный фон и в светлом режиме сайта.
    highlight({ registerDefaultThemes: false, themes: { light: darkTheme, dark: darkTheme } })
  ],
  class: '*:first:mt-0 *:last:mb-0'
})
