// Stamps each build with a version number and date, so the app can show which version it is
// and tell when a newer one has been published. The number goes up by one with each release.
import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const v = new Date().toISOString().slice(0, 16).replace('T', ' ');
let n = 0;
try { n = +execSync('git rev-list --count HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() + 1; } catch { /* not a git checkout */ }
const version = `1.${n}`;
writeFileSync('src/build.js', `export const BUILD = '${v}';\nexport const VERSION = '${version}';\n`);
writeFileSync('docs/version.json', JSON.stringify({ build: v, version }) + '\n');
