import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const backend = process.env.SPIDER_API_TARGET || 'http://127.0.0.1:8000'
const proxy = {
  target: backend,
  // Keep the browser's Host for the existing same-origin CSRF check.
  changeOrigin: false,
}

export default defineConfig({
  base: '/app/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    strictPort: true,
    // Vite ignores proxy requests outside a non-root base unless its proxy
    // handles them before the base middleware. Leave legacy links absolute.
    proxy: {
      '^/(?:$|(?:api|static|login|apk|accounting|warehouse|reports|monitoring|notifications|stats|absences|assistant|no-access|plan-print|games|healthz|favicon\\.ico|ca\\.crt)(?:[/?]|$))': proxy,
    },
  },
})
