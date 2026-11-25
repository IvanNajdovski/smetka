export const THEME_STORAGE_KEY = 'smetka.theme';
export const DARK_SCHEME_QUERY = '(prefers-color-scheme: dark)';
/** the class on <html> that switches globals.css to the dark tokens */
export const DARK_THEME_CLASS = 'dark';

// runs before hydration (app/layout.tsx) so the right class is on <html>
// before first paint: the stored choice, else the system's
export const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("${THEME_STORAGE_KEY}");
    var dark = stored === "dark" || (stored !== "light" && window.matchMedia("${DARK_SCHEME_QUERY}").matches);
    document.documentElement.classList.toggle("${DARK_THEME_CLASS}", dark);
  } catch (e) {}
})();
`;
