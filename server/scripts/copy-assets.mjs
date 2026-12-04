// Copy non-TypeScript assets (SQL migrations) into dist so `node dist/index.js` runs.
import fs from 'node:fs';
import path from 'node:path';
const from = 'src/db/migrations';
const to = 'dist/db/migrations';
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to, { recursive: true });
for (const f of fs.readdirSync(from)) fs.copyFileSync(path.join(from, f), path.join(to, f));
console.log(`copied ${fs.readdirSync(to).length} migration file(s) to dist`);
