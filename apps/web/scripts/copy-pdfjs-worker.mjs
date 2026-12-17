// The flyer viewer's pdf.js reads PDFs in a web worker; serve that worker
// from public/pdfjs/ (named with the installed version, which the viewer
// reads from pdf.js itself) rather than a CDN, so visitors only talk to us.
// Copied from node_modules on every dev and build (gitignored). The legacy
// build: it runs on older phone browsers the modern one refuses.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve('pdfjs-dist/package.json'));
const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const outDir = join(import.meta.dirname, '..', 'public', 'pdfjs');
mkdirSync(outDir, { recursive: true });
copyFileSync(join(pkgDir, 'legacy', 'build', 'pdf.worker.min.mjs'), join(outDir, `pdf.worker-${version}.min.mjs`));
