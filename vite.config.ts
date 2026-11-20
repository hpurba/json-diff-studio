import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  cacheDir: mode === 'browser-test' ? 'node_modules/.vite-browser-test' : 'node_modules/.vite',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1050,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'ag-grid', test: /node_modules\/ag-grid-(community|react)\// },
            { name: 'react-runtime', test: /node_modules\/(react|react-dom|scheduler)\// },
          ],
        },
      },
    },
  },
}))
