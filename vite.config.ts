import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1'])

/**
 * Refuses to start a dev or preview server that other machines could reach.
 *
 * A dev server runs code and reads files with the developer's own rights, and
 * exposing one with `--host` is what made CVE-2026-140097 (exploited in December
 * 2026 to steal cloud and AI-tool credentials) reachable. Upgrading Vite fixed
 * that hole; this keeps the next one out of reach. A config value alone would
 * not do: `--host` on the command line overrides it.
 */
function loopbackOnly(): Plugin {
  const check = (host: string | boolean | undefined) => {
    if (host === undefined || host === false || (typeof host === 'string' && LOOPBACK.has(host))) return
    throw new Error(
      `Refusing to listen on ${host === true ? 'every network interface' : host}: this server must stay on this machine. Run it without --host.`,
    )
  }
  return {
    name: 'loopback-only',
    configureServer: ({ config }) => check(config.server.host),
    configurePreviewServer: ({ config }) => check(config.preview.host),
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: '/routemapper/',
  plugins: [react(), loopbackOnly()],
  // PHORA is its own page: it loads none of the map's data, and can move to its own repository.
  build: { rolldownOptions: { input: { index: 'index.html', phora: 'phora/index.html' } } },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  test: {
    include: ['src/**/*.test.ts', 'tools/**/*.test.mjs'],
  },
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
})
