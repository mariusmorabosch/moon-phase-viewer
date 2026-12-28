import { defineConfig, type Plugin } from 'vite'

// Puts the script inside index.html, so the build is one file that opens anywhere.
const singleFile = (): Plugin => ({
  name: 'single-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html']
    if (html?.type !== 'asset') return
    let page = String(html.source)
    for (const [name, chunk] of Object.entries(bundle)) {
      if (chunk.type !== 'chunk') continue
      page = page.replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
      const code = chunk.code.replace(/<\/script/g, '<\\/script')
      page = page.replace('</body>', () => `<script type="module">${code}</script>\n</body>`)
      delete bundle[name]
    }
    html.source = page
  },
})

export default defineConfig({
  base: './',
  build: { assetsInlineLimit: 10_000_000, modulePreload: false },
  plugins: [singleFile()],
})
