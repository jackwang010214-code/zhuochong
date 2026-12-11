import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const rendererRoot = resolve(projectRoot, 'src');

export default defineConfig({
  root: rendererRoot,
  base: './',
  plugins: [vue()],
  build: {
    outDir: resolve(projectRoot, 'dist-renderer'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        pet: resolve(rendererRoot, 'pet.html'),
        settings: resolve(rendererRoot, 'settings.html')
      }
    }
  }
});
