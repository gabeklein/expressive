import { defineConfig } from 'vite';
import mdx from '@expressive/mdx/vite';
import edit from '@expressive/mdx/edit';

export default defineConfig({
  server: { port: Number(process.env.PORT) },
  plugins: [edit(), mdx()]
});
