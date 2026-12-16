import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The dev server owns the browser origin, so it proxies every backend path to
// the API. That keeps cookies same-site no matter whether the app is opened at
// localhost or 127.0.0.1 (P1-4).
const apiTarget = process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8001'
const backendPaths = [
  '/api',
  '/transcript',
  '/update-map',
  '/node',
  '/session',
  '/stream',
  '/video-info',
  '/output-language',
]
// Exact-segment prefixes: a bare `/node` key would also proxy Vite's own
// `/node_modules/...` requests to the backend and leave the dev page blank.
const proxy = Object.fromEntries(
  backendPaths.map((path) => [
    `^${path}(?:[/?]|$)`,
    { target: apiTarget, changeOrigin: true },
  ]),
)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { proxy },
  build: {
    // markmap + d3 + katex are lazily loaded (see App.tsx), so the initial
    // bundle stays small without hand-splitting interdependent vendor modules.
    chunkSizeWarningLimit: 700,
  },
})
