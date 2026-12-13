// Fails when source code uses a TypeScript non-null assertion (`x!.y`, `x!;`, `xs[0]!`).
// The project rule is to prove the invariant or handle the null instead.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const PATTERN = /[\w)\]]!(?=[.;,)[\s])/;
const roots = process.argv.slice(2);
const hits = [];

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await walk(path);
    else if (/\.tsx?$/.test(entry.name)) {
      const lines = (await readFile(path, 'utf8')).split('\n');
      lines.forEach((line, i) => {
        if (!line.trimStart().startsWith('//') && PATTERN.test(line)) {
          hits.push(`${path}:${i + 1}: ${line.trim()}`);
        }
      });
    }
  }
}

for (const root of roots) await walk(root);
if (hits.length > 0) {
  console.error(`Non-null assertions are not allowed:\n${hits.join('\n')}`);
  process.exit(1);
}
