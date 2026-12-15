// Set an app user's password without it appearing anywhere: asks for it
// twice with hidden input, hashes it with bcrypt (cost 10, as the API does)
// and writes only the hash, through the local Postgres container.
// Run from services/api:  node scripts/set-password.mjs <email>
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const bcrypt = require('bcryptjs');

const email = process.argv[2];
if (!email) {
  console.error('usage: node scripts/set-password.mjs <email>');
  process.exit(1);
}

const ask = (prompt) =>
  new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        process.exit(1);
      } else if (ch === '\u007f') {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on('data', onData);
  });

const password = await ask('New password: ');
if ((await ask('Again: ')) !== password) {
  console.error('the two passwords differ; nothing changed');
  process.exit(1);
}
if (password.length < 8 || password.length > 72) {
  console.error('8 to 72 characters; nothing changed');
  process.exit(1);
}

const hash = bcrypt.hashSync(password, 10);
const env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
const url = env.match(/^DATABASE_URL=(.*)$/m)?.[1]?.replace(/^"|"$/g, '');
if (!url) {
  console.error('no DATABASE_URL in services/api/.env');
  process.exit(1);
}
// values go in as psql variables on stdin, never on the command line
const sql = `\\set email '${email.replace(/'/g, "''")}'\n\\set hash '${hash}'\nupdate app_users set password_hash = :'hash' where lower(email) = lower(:'email');\n`;
const out = spawnSync('docker', ['exec', '-i', 'smetka-postgres-1', 'psql', url, '-At', '-v', 'ON_ERROR_STOP=1'], {
  input: sql,
  encoding: 'utf8',
});
if (out.status !== 0) {
  console.error(out.stderr.trim());
  process.exit(1);
}
console.log(out.stdout.trim() === 'UPDATE 1' ? 'password changed' : `no change (${out.stdout.trim()})`);
