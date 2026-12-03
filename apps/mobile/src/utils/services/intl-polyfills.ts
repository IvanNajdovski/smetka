// Hermes has no Intl.PluralRules, so every ICU plural message
// ("{count, plural, one {...} other {...}}") would print its key instead.
// FormatJS fills it in, with only the app's three languages; each polyfill
// installs itself only where the engine lacks it, in dependency order.
// Imported first thing in app/_layout.tsx.
import '@formatjs/intl-getcanonicallocales/polyfill.js';
import '@formatjs/intl-locale/polyfill.js';
import '@formatjs/intl-pluralrules/polyfill.js';
import '@formatjs/intl-pluralrules/locale-data/en.js';
import '@formatjs/intl-pluralrules/locale-data/mk.js';
import '@formatjs/intl-pluralrules/locale-data/sq.js';
