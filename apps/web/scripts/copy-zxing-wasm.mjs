// The receipt scanner's barcode reader (zxing-wasm) loads a .wasm file at
// run time; serve our own copy from public/zxing/ instead of its jsDelivr
// default, so visitors only talk to us. Copied from node_modules on every
// dev and build, so it always matches the installed version (gitignored).
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
// package.json isn't exported: step up from the reader entry (dist/cjs/reader/index.js)
const pkgDir = join(dirname(require.resolve('zxing-wasm/reader')), '..', '..', '..');
const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
const outDir = join(import.meta.dirname, '..', 'public', 'zxing');
mkdirSync(outDir, { recursive: true });
copyFileSync(join(pkgDir, 'dist', 'reader', 'zxing_reader.wasm'), join(outDir, `zxing_reader-${version}.wasm`));
