// After a build: lists the code chunks in the service worker so they're kept for offline use,
// and names the cache after the version so each update replaces the old files.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const chunks = readdirSync('docs/chunks').filter((f) => f.endsWith('.js')).map((f) => 'chunks/' + f);
const { version } = JSON.parse(readFileSync('docs/version.json', 'utf8'));
let sw = readFileSync('docs/sw.js', 'utf8');
sw = sw.replace(/const CACHE = '[^']*';/, `const CACHE = 'mfs-shell-${version}';`);
sw = sw.replace(/const CHUNKS = \[[^\]]*\];\n?/, '');
sw = sw.replace(/(const SHELL = \[[\s\S]*?\];)/, `$1\nconst CHUNKS = ${JSON.stringify(chunks)};`);
sw = sw.replace("c.addAll(SHELL)", "c.addAll([...SHELL, ...CHUNKS])");
writeFileSync('docs/sw.js', sw);
