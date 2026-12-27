import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  // The page may only contact itself, plus the login and report servers when they are set up.
  // Wikimedia is only used by the owner, to find free photos of public figures.
  const services = [env.VITE_SUPABASE_URL, env.VITE_API_URL, env.VITE_SUPABASE_URL && 'https://*.wikimedia.org'].filter(Boolean).join(' ')
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${env.VITE_SUPABASE_URL ? `${env.VITE_SUPABASE_URL} https://*.wikimedia.org` : ''}`.trim(),
    `connect-src 'self' ${services}`.trim(),
    "object-src 'none'",
    "base-uri 'none'",
  ].join('; ')

  return {
    // Relative paths, so the build works in a subfolder and inside the Android app.
    base: './',
    plugins: [
      react(),
      {
        name: 'content-security-policy',
        transformIndexHtml: () => command === 'build'
          ? [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' as const }]
          : [],
      },
    ],
    server: { proxy: { '/api': 'http://localhost:8787' } },
  }
})
