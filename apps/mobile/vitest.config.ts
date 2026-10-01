import { defineConfig } from 'vitest/config';

// Unit tests cover pure helpers only (no react-native imports) — they run in
// plain Node. Screens/components need a device or a dev build; see CLAUDE.md.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['src/**/*.spec.ts'],
  },
});
