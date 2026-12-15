import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function revision(root) {
  const hash = createHash('sha256');
  for (const dir of ['apps', 'packages']) {
    for (const item of readdirSync(join(root, dir), { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name).slice(root.length + 1))
      .sort()) {
      hash.update(item + '\0').update(
        createHash('sha256')
          .update(readFileSync(join(root, item)))
          .digest()
      );
    }
  }
  return hash.digest('hex');
}
