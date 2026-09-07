import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'

const CESIUM_BUILD = path.resolve(__dirname, 'node_modules/cesium/Build/Cesium')
const CESIUM_BASE_URL = '/cesium/'

function cesiumPlugin() {
  let isBuild = false

  return {
    name: 'cesium-manual',

    config(_cfg: any, { command }: { command: string }) {
      isBuild = command === 'build'
      return {
        define: {
          // Tells Cesium where to find its workers/assets at runtime
          CESIUM_BASE_URL: JSON.stringify(CESIUM_BASE_URL),
        },
      }
    },

    // Dev: serve pre-built Cesium files at /cesium/
    configureServer(server: any) {
      server.middlewares.use(
        '/cesium/',
        (req: any, res: any, next: any) => {
          const filePath = path.join(CESIUM_BUILD, req.url ?? '')
          if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
            res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
            const mime: Record<string, string> = {
              '.js':   'application/javascript',
              '.css':  'text/css',
              '.png':  'image/png',
              '.jpg':  'image/jpeg',
              '.wasm': 'application/wasm',
              '.json': 'application/json',
            }
            res.setHeader('Content-Type', mime[path.extname(filePath)] ?? 'application/octet-stream')
            fs.createReadStream(filePath).pipe(res)
          } else {
            next()
          }
        }
      )
    },

    // Build: copy Cesium pre-built assets to dist/cesium/
    async closeBundle() {
      if (!isBuild) return
      const { cp } = await import('fs/promises')
      const outDir = 'dist/cesium'
      for (const folder of ['Assets', 'Workers', 'ThirdParty', 'Widgets']) {
        await cp(path.join(CESIUM_BUILD, folder), path.join(outDir, folder), { recursive: true })
      }
      await cp(path.join(CESIUM_BUILD, 'Cesium.js'), path.join(outDir, 'Cesium.js'))
    },

    // Inject Cesium <script> and <link> into index.html
    transformIndexHtml() {
      return [
        {
          tag: 'link',
          attrs: { rel: 'stylesheet', href: `${CESIUM_BASE_URL}Widgets/widgets.css` },
          injectTo: 'head-prepend' as const,
        },
        {
          tag: 'script',
          attrs: { src: `${CESIUM_BASE_URL}Cesium.js` },
          // Must load before the app bundle so window.Cesium exists at runtime
          injectTo: 'head-prepend' as const,
        },
      ]
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cesiumPlugin()],

  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },

  optimizeDeps: {
    // cesium is loaded via <script> tag — never pre-bundle it
    exclude: ['cesium'],
  },

  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },

  build: {
    chunkSizeWarningLimit: 5000,
  },
})
