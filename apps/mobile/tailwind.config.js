/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./App.tsx', './src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      // same token names as apps/web's globals.css — see .claude/rules/theming.md
      colors: {
        ink: 'var(--ink)',
        'ink-hover': 'var(--ink-hover)',
        paper: 'var(--paper)',
        background: 'var(--background)',
        foreground: 'var(--foreground)',
        'ink-2': 'var(--ink-2)',
        slate: 'var(--slate)',
        teal: 'var(--teal)',
        amber: 'var(--amber)',
        danger: 'var(--danger)',
        surface: 'var(--surface)',
      },
    },
  },
  plugins: [],
};
