// The sample guide stays in a Docker volume between starts, so newer software can meet an older one.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const version = (folder) => JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')).schemaVersion;
// One sentence with both versions and what to run, or '' when the saved guide can be used.
export function guideIssue(saved, current) {
  if (!existsSync(join(saved, 'manifest.json'))) return '';
  const was = version(saved);
  const now = version(current);
  if (was === now) return '';
  return (
    'The saved sample guide is on Contexture ' +
    (was ?? 'an unknown version') +
    ' and the software is now ' +
    now +
    '. In examples/monorepo run docker compose down --volumes, then start the sample again. That deletes the sample guide, its reports and its keys.'
  );
}
