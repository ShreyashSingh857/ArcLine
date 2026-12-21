import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

// Export the JSON downloaded from the dashboard to a new directory.
const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('Usage: node scripts/export-build-files.mjs <build.json> <new-directory>');
const files = JSON.parse(await readFile(input, 'utf8'));
if (!Array.isArray(files) || !files.length || files.length > 1000) throw Error('Invalid build');
const root = resolve(output), seen = new Set(), entries = [];
for (const file of files) {
  if (!file || typeof file.path !== 'string' || typeof file.content !== 'string' ||
      !/^[A-Za-z0-9_./-]+$/.test(file.path) ||
      file.path.split('/').some(part => !part || part === '.' || part === '..' || part.toLowerCase() === 'node_modules' || part.toLowerCase() === '.git'))
    throw Error('Invalid build file');
  const target = resolve(root, file.path), key = target.toLowerCase();
  if (!target.startsWith(root + sep) || seen.has(key)) throw Error('Invalid or duplicate path');
  seen.add(key); entries.push({ target, content:file.content });
}
// Require a new directory to avoid overwriting existing files or following links.
await mkdir(root);
for (const { target, content } of entries) {
  await mkdir(dirname(target), { recursive:true });
  await writeFile(target, content, { flag:'wx' });
}
console.log('Exported build to', root);
