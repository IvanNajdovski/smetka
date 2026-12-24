const plugin = require('tailwindcss/plugin');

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
        'photo-empty': 'var(--photo-empty)',
        'logo-plate': 'var(--logo-plate)',
        'logo-plate-dark': 'var(--logo-plate-dark)',
        line: 'var(--line)',
        'teal-soft': 'var(--teal-soft)',
        'amber-soft': 'var(--amber-soft)',
        'danger-soft': 'var(--danger-soft)',
      },
      // the Сметка wordmark only, as on the site (one weight: no font-semibold)
      fontFamily: { brand: ['PT Mono'] },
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
  plugins: [
    // React Native has no inherited font, so every text size and text color
    // class sets the site's (app.json bundles Geist 400-700 as one family;
    // font-medium, -semibold and -bold pick the weight). As components, so
    // font-brand still wins.
    plugin(({ matchComponents, theme }) => {
      const colors = Object.entries(theme('colors')).filter(([, value]) => typeof value === 'string');
      matchComponents(
        { text: () => ({ fontFamily: 'Geist' }) },
        { values: { ...theme('fontSize'), ...Object.fromEntries(colors) }, type: ['lookup'] },
      );
    }),
  ],
};
