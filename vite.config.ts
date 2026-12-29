import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { randomBytes } from 'node:crypto'

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  for (const [name] of Object.entries(env)) {
    if (/SECRET|SERVICE_ROLE|PASSWORD|TOKEN/.test(name)) throw new Error(`Private credentials must not be exposed through ${name}.`)
  }

  const nonce = command === 'serve' ? randomBytes(24).toString('base64') : undefined
  return {
    plugins: [react(), {
      name: 'novex-dev-csp',
      apply: 'serve',
      transformIndexHtml: {
        order: 'pre',
        handler: html => html.replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`)
      }
    }],
    html: { cspNonce: nonce },
    optimizeDeps: { entries: ['index.html'] },
    base: './',
    server: { host: '127.0.0.1', port: 5173, strictPort: true, watch: { ignored: ['**/release/**', '**/dist/**'] } }
  }
})
