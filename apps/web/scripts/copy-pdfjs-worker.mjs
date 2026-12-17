// The flyer viewer's pdf.js reads PDFs in a web worker; serve that worker
// from public/pdfjs/ (named with the installed version, which the viewer
// reads from pdf.js itself) rather than a CDN, so visitors only talk to us.
// Copied from node_modules on every dev and build (gitignored). The legacy
// build: it runs on older phone browsers the modern one refuses. Its image
// decoders go beside it in wasm-<version>/ (the viewer's `wasmUrl`): without
// openjpeg a PDF whose pages are JPEG 2000 (Ramstore's catalog) draws white.
import { copyFileSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('pdfjs-dist/package.json'));
const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const outDir = join(import.meta.dirname, '..', 'public', 'pdfjs');
mkdirSync(outDir, { recursive: true });
copyFileSync(join(pkgDir, 'legacy', 'build', 'pdf.worker.min.mjs'), join(outDir, `pdf.worker-${version}.min.mjs`));
const wasmDir = join(outDir, `wasm-${version}`);
mkdirSync(wasmDir, { recursive: true });
// the decoders and their licences; not quickjs (scripting, which we don't enable)
for (const name of readdirSync(join(pkgDir, 'wasm'))) {
  if (/^(openjpeg|jbig2|qcms)|^LICENSE_(OPENJPEG|JBIG2|QCMS|PDFJS_(OPENJPEG|JBIG2|QCMS))$/.test(name)) {
    copyFileSync(join(pkgDir, 'wasm', name), join(wasmDir, name));
  }
}
