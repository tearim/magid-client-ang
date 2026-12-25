import { defineConfig } from 'vitest/config'
import angular from '@analogjs/vite-plugin-angular'
import { existsSync, readdirSync, readFileSync, rmdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

function versionOf(packageJson: string): string {
  return (JSON.parse(readFileSync(packageJson, 'utf-8')) as { version?: string }).version ?? 'unknown'
}

// The installed @magiden/client-core's version, from its package.json in the nearest node_modules (the workspace
// hoists it to the repository root); its exports map doesn't export package.json, so it can't be imported.
function installedCoreVersion(): string {
  for (let dir = here; ; dir = dirname(dir)) {
    const packageJson = join(dir, 'node_modules', '@magiden', 'client-core', 'package.json')
    if (existsSync(packageJson)) return versionOf(packageJson)
    if (dirname(dir) === dir) return 'unknown'
  }
}

// The versions the options dialog shows (src/versions.d.ts), taken from the packages at build time.
const versions = {
  __APP_VERSION__: JSON.stringify(versionOf(join(here, 'package.json'))),
  __CORE_VERSION__: JSON.stringify(installedCoreVersion()),
}

// `vite build` builds the full app (dist/). `vite build --mode embed` builds the embeddable Magid (dist-embed/:
// magid-embed.js with Angular bundled in, plus magid-embed.css, which mountMagid loads next to the script).
// Angular's compiler runs as a Vite plugin (@analogjs/vite-plugin-angular), so the app has the same build as rct.
export default defineConfig(({ mode }) => ({
  // relative asset URLs: the app works from a sub-folder of a web server
  base: './',
  plugins: [
    angular({ tsconfig: mode === 'test' ? 'tsconfig.spec.json' : 'tsconfig.app.json' }),
    // Analog takes every library build for an Angular library and writes declarations (.d.ts) beside it when the
    // build closes; the embed is a script, not a library: they are removed after it.
    {
      name: 'magid-embed-no-declarations',
      apply: 'build',
      closeBundle: {
        order: 'post',
        sequential: true,
        handler() {
          if (mode !== 'embed') return
          const out = join(here, 'dist-embed')
          const prune = (dir: string): boolean => {
            for (const entry of readdirSync(dir, { withFileTypes: true })) {
              const path = join(dir, entry.name)
              if (entry.isDirectory()) { if (prune(path)) rmdirSync(path) }
              else if (/\.d\.ts(\.map)?$/.test(entry.name)) rmSync(path)
            }
            return dir !== out && readdirSync(dir).length === 0
          }
          if (existsSync(out)) prune(out)
        },
      },
    },
  ],
  define: versions,
  resolve: { mainFields: ['module'] },
  ...(mode === 'embed' && {
    build: {
      outDir: 'dist-embed',
      emptyOutDir: true,
      cssCodeSplit: false,
      lib: {
        entry: 'src/embed/index.ts',
        formats: ['es'],
        fileName: () => 'magid-embed.js',
        cssFileName: 'magid-embed',
      },
    },
  }),
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.ts'],
    passWithNoTests: true,
  },
  server: {
    allowedHosts: true,
    // The Magid server under the dev server's own origin, so a page opened through a tunnel (ngrok) reaches it
    // through the same tunnel: set the server URL to https://<tunnel-host>/magid in the options dialog.
    proxy: {
      '/magid': {
        target: 'http://localhost:8090',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/magid/, ''),
      },
    },
  },
}))
