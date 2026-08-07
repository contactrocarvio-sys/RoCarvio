import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, resolve, dirname } from 'node:path';

const root = resolve(new URL('..', import.meta.url).pathname);
const htmlFiles = (await readdir(root)).filter((name) => extname(name).toLowerCase() === '.html');
const attributePattern = /(src|href|data-load-script)=(['"])([^'"#?]+)(?:\?[^'"#]*)?\2/g;

const digest = async (filePath) => createHash('sha256')
  .update(await readFile(filePath))
  .digest('hex')
  .slice(0, 12);

let changed = 0;
for (const name of htmlFiles) {
  const htmlPath = resolve(root, name);
  const baseDir = dirname(htmlPath);
  const original = await readFile(htmlPath, 'utf8');
  let output = '';
  let cursor = 0;
  for (const match of original.matchAll(attributePattern)) {
    output += original.slice(cursor, match.index);
    const [full, attribute, quote, target] = match;
    if (/^(?:https?:|mailto:|tel:|data:|javascript:)/i.test(target) || target.endsWith('.html')) {
      output += full;
      cursor = match.index + full.length;
      continue;
    }
    const filePath = attribute === 'data-load-script'
      ? resolve(root, 'assets/js/pages', target)
      : resolve(baseDir, target);
    try {
      if (!(await stat(filePath)).isFile()) throw new Error('not file');
      output += `${attribute}=${quote}${target}?v=${await digest(filePath)}${quote}`;
    } catch {
      output += full;
    }
    cursor = match.index + full.length;
  }
  output += original.slice(cursor);
  if (output !== original) {
    await writeFile(htmlPath, output);
    changed += 1;
  }
}
console.log(`Versioned local assets in ${changed} HTML files.`);
