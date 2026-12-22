// Stamps each build so the app can tell when a newer version has been published.
import { writeFileSync } from 'node:fs';
const v = new Date().toISOString().slice(0, 16).replace('T', ' ');
writeFileSync('src/build.js', `export const BUILD = '${v}';\n`);
writeFileSync('docs/version.json', JSON.stringify({ build: v }) + '\n');
