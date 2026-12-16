import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';

test('agent startup never checks for releases',()=>{
  assert.doesNotMatch(readFileSync('plugins/contexture/hooks/hooks.json','utf8'),/update\.mjs|github\.com|release on main/);
  assert.equal(existsSync('plugins/contexture/hooks/update.mjs'),false);
});
