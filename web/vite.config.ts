import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  // Relative asset paths: works at https://<user>.github.io/<repo>/ and locally.
  base: './',
  plugins: [svelte()],
  // Workers are ES modules in dev and in the build (created with { type: 'module' }).
  worker: { format: 'es' },
  build: { target: 'es2020' },
  // Allow importing ../puzzles/*.txt (sample puzzles live at the repo root).
  server: { fs: { allow: ['..'] } },
});
