import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'

// https://vite.dev/config/
export default defineConfig(() => {
  const tlsCert = process.env.FINOPS_LOCAL_TLS_CERT
  const tlsKey = process.env.FINOPS_LOCAL_TLS_KEY
  if (Boolean(tlsCert) !== Boolean(tlsKey)) throw new Error('Set both local TLS certificate and key paths')
  return {
    base: '/automations/',
    plugins: [react()],
    server: {
      ...(tlsCert && tlsKey ? { https: { cert: readFileSync(tlsCert), key: readFileSync(tlsKey) } } : {}),
      proxy: {
        '/.well-known/oauth-authorization-server': {
          target: process.env.FINOPS_API_PROXY_TARGET || 'http://127.0.0.1:3000',
          changeOrigin: true,
        },
        '/automations/api': {
          target: process.env.FINOPS_API_PROXY_TARGET || 'http://127.0.0.1:3000',
          changeOrigin: true,
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: './src/setupTests.ts',
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    },
  }
})
