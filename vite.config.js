import { defineConfig } from 'vite';

export default defineConfig({
  test: {
    globals: true,
    include: ['test.js', '**/*.{test,spec}.{js,ts}'],
  },
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'graphql-query-merger',
      formats: ['es', 'umd'],
      fileName: (format) => `index.${format}.js`,
    },
    rollupOptions: {
      external: ['graphql'],
      output: {
        globals: {
          graphql: 'graphql',
        },
      },
    },
    minify: true,
  },
});
