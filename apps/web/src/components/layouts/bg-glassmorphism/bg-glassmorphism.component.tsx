// soft blurred color blobs behind a dark panel — screen-blended (not multiply,
// since multiply darkens further and this sits on an already-dark bg-ink panel)
export const BgGlassmorphism = () => (
  <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
    <span className="absolute -left-16 top-0 block h-72 w-72 rounded-full bg-teal opacity-30 mix-blend-screen blur-3xl lg:h-96 lg:w-96" />
    <span className="absolute -right-16 bottom-0 block h-72 w-72 rounded-full bg-amber opacity-20 mix-blend-screen blur-3xl lg:h-96 lg:w-96" />
  </div>
);
