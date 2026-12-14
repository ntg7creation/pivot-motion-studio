import { defineConfig } from 'vite'

export default defineConfig({
  optimizeDeps: {
    include: [
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/loaders/BVHLoader.js',
      'three/addons/controls/OrbitControls.js',
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/three.core')) return 'three-core'
          if (id.includes('/node_modules/three/')) return 'three-renderer'
        },
      },
    },
  },
})
