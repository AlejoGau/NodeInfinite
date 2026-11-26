import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const OLLAMA_TARGET = 'http://127.0.0.1:11434';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // El asistente habla con un modelo local (Ollama) a través de este proxy de desarrollo,
      // así el navegador no necesita permisos de CORS. En producción lo reemplaza el backend.
      '/ollama': {
        target: OLLAMA_TARGET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ollama/, ''),
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'));
        },
      },
    },
  },
});
