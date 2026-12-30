import { defineConfig } from 'vite';
import mdx from '@expressive/mdx/vite';
import edit from '@expressive/mdx/edit';

export default defineConfig({ plugins: [edit(), mdx()] });
