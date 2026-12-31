import { defineConfig } from 'vitest/config';

// Roost is TypeScript, so Vitest has to compile it too.
export default defineConfig({
  resolve: { alias: { '@roost': new URL('./node_modules/roost', import.meta.url).pathname } },
  test: { server: { deps: { inline: [/roost/] } } },
});
