import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
const root = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
    plugins: [react(), tailwindcss()],
    resolve: {
        alias: {
            '@': path.resolve(root, 'src'),
        },
    },
    server: {
        proxy: {
            '/healthz': 'http://127.0.0.1:8080',
            '/v1': { target: 'http://127.0.0.1:8080', ws: true },
        },
    },
});
