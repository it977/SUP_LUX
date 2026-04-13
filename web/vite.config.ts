import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

function manualChunks(id: string) {
  if (!id.includes('node_modules')) {
    return undefined
  }

  if (id.includes('lucide-react')) {
    return 'vendor-icons'
  }

  if (id.includes('recharts')) {
    return 'vendor-charts'
  }

  if (id.includes('@supabase')) {
    return 'vendor-supabase'
  }

  if (id.includes('@radix-ui')) {
    return 'vendor-ui'
  }

  if (id.includes('react') || id.includes('scheduler')) {
    return 'vendor-react'
  }

  return 'vendor-misc'
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
})
