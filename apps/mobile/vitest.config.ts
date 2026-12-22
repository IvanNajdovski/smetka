import { defineConfig } from 'vitest/config';

// Unit tests run in plain Node: pure helpers, and the shopping list provider
// with react-native and the API mocked. Screens/components need a device or a
// dev build; see CLAUDE.md.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['src/**/*.spec.{ts,tsx}'],
  },
});
