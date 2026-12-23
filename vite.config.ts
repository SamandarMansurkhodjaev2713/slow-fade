import { defineConfig, type Plugin } from 'vite';
import { en } from './src/content/en';
import { ru } from './src/content/ru';
import { FILES, type Page, render } from './src/pages/render';

const PAGES = Object.entries(FILES) as [Page, string][];

/** Both languages are written into the HTML at build time, so the text is there before any script. */
const pages = (): Plugin => ({
  name: 'slow-fade-pages',
  transformIndexHtml: {
    order: 'pre',
    handler(html, { path }) {
      const file = path.split('/').pop() || 'index.html';
      const page = PAGES.find(([, name]) => name === file)?.[0];
      return page ? render(html, path.includes('/ru/') ? ru : en, page) : html;
    },
  },
});

export default defineConfig({
  base: './',
  plugins: [pages()],
  server: { port: 5104, strictPort: true },
  preview: { port: 5204, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: Object.fromEntries(
        PAGES.flatMap(([, file]) => [
          [file, file],
          [`ru-${file}`, `ru/${file}`],
        ]),
      ),
    },
  },
});
