/** @type {import('tailwindcss').Config} */
module.exports = {
  // 'class': the app's own theme choice (context/theme) sets NativeWind's
  // colorScheme; with 'media' it could only follow the OS
  darkMode: 'class',
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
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
        photo: 'var(--photo)',
        'logo-plate': 'var(--logo-plate)',
        'logo-plate-dark': 'var(--logo-plate-dark)',
        line: 'var(--line)',
        'teal-soft': 'var(--teal-soft)',
        'amber-soft': 'var(--amber-soft)',
        'danger-soft': 'var(--danger-soft)',
      },
      // the same edgy corners as apps/web's globals.css (--radius-card,
      // --radius-control, --radius-chip); rounded-full only for circles.
      // Tailwind's own lg/xl/2xl are pulled in too.
      borderRadius: {
        card: '4px',
        control: '2px',
        chip: '2px',
        lg: '4px',
        xl: '4px',
        '2xl': '4px',
      },
    },
  },
  plugins: [],
};
