// Guide files a team commits must not become Git-ignored, in throwaway projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {appendFileSync,existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {project} from './fixtures/change-project.mjs';
import {ignored} from '../plugins/contexture/skills/contexture-maintain/scripts/ignored.mjs';

const reference='contexture/products/shop/reference.json',base='.contexture-runtime/\n';
function guarded(t){
  const at=project(t);
  const tool=(tool_name,tool_input,more)=>at.event('PreToolUse',{tool_name,tool_input,...more})?.hookSpecificOutput;
  const write=(path,content)=>tool('Write',{file_path:join(at.root,path),content});
  // Run one command the way a client does.
  const shell=(command,{fails=false}={})=>{
    const fields={tool_name:'Bash',tool_input:{command},tool_use_id:command};
    assert.equal(at.event('PreToolUse',fields),null,'allowed to run: '+command);
    try{at.run('sh',['-c',command])}catch(error){if(!fails)throw error}
    return at.event(fails?'PostToolUseFailure':'PostToolUse',fields);
  };
  return {...at,tool,shell,propose:write};
}
const refused=(said,...parts)=>{
  assert.equal(said?.permissionDecision,'deny');
  for(const part of parts)assert(said.permissionDecisionReason.includes(part),said.permissionDecisionReason);
};

test('an edit that would hide a guide file is refused, with the line and the file named',t=>{
  const {root,tool,propose,git}=guarded(t);
  // The reference is already tracked, so Git itself would keep quiet about it.
  assert.equal(git('ls-files',reference).stdout.trim(),reference);
  refused(propose('.gitignore',base+reference+'\n'),'Line 2 of .gitignore, "'+reference+'", hides '+reference+' (rebuilt).','Ask the user before changing how they are tracked','A large file is not a reason');
  const written=propose('.gitignore',base+'contexture/products/shop/business-rules/\n');
  refused(written,'business-rules/fee.json and 2 more written guide files','Nothing can rebuild them');assert.doesNotMatch(written.permissionDecisionReason,/Rebuilt guide files/);
  refused(propose('.gitignore',base+'contexture/\n'),'more written guide files, and ','more rebuilt guide files.','Nothing can rebuild them','Ask the user before changing');
  for(const line of ['*.json','contexture/','contexture','/contexture/products/*/reference.json','**/diagrams/','business_protections.yaml'])
    refused(propose('.gitignore',base+line+'\n'),'Line 2 of .gitignore, "'+line+'"');
  // The index also keeps the rule locks, so it counts as written.
  refused(propose('.gitignore',base+'contexture/products/shop/index.json\n'),'index.json (written)');
  refused(propose('contexture/.gitignore','products/\n'),'Line 1 of contexture/.gitignore, "products/"');
  refused(propose('contexture/products/shop/.gitignore','*\n'),'contexture/products/shop/.gitignore');
  refused(propose('.git/info/exclude','# mine\ncontexture/diagrams/\n'),'Line 2 of .git/info/exclude','contexture/diagrams/solution.html');
  const file_path=join(root,'.gitignore');
  refused(tool('Edit',{file_path,old_string:base,new_string:base+'*.json\n'}),'"*.json"');
  refused(tool('MultiEdit',{file_path,edits:[{old_string:base,new_string:base+'dist/\n'},{old_string:'dist/',new_string:'contexture/'}]}),'"contexture/"');
  const patch=body=>tool('apply_patch',{command:'*** Begin Patch\n'+body+'*** End Patch\n'});
  refused(patch('*** Update File: .gitignore\n@@\n '+base+'+contexture/products/\n'),'"contexture/products/"');
  refused(patch('*** Add File: contexture/.gitignore\n+*.html\n'),'contexture/diagrams/solution.html');
  // Nothing was written by asking.
  assert.equal(readFileSync(file_path,'utf8'),base);assert(!existsSync(join(root,'contexture/.gitignore')));
});

test('other ignore changes pass, and so does taking a bad line out',t=>{
  const {root,tool,propose,git}=guarded(t),file_path=join(root,'.gitignore');
  const keep='node_modules/\n*.log\ncontexture/inspector/*/dev/\n/contexture/[0-9]*.[0-9]*/\n*.json\n!contexture/**/*.json\n';
  assert.equal(propose('.gitignore',base+keep),undefined);
  assert.equal(propose('src/.gitignore','*.json\ncontexture/\n'),undefined);
  assert.equal(propose('contexture/.gitignore','/[0-9]*.[0-9]*/\n'),undefined);
  writeFileSync(file_path,base+'dist/\ncontexture/\n*.json\n');
  // One of two bad lines goes. The other was there before this edit.
  assert.equal(tool('Edit',{file_path,old_string:'contexture/\n',new_string:''}),undefined);
  assert.equal(tool('Edit',{file_path,old_string:'dist/',new_string:'build/'}),undefined);
  writeFileSync(file_path,base+keep);
  assert.deepEqual(ignored(root),[]);
  assert.equal(git('commit','-qam','Ignore builds').status,0);
});

test('a command that hides a guide file is reported once it ran, and an older line is not blamed on it',t=>{
  const {root,shell,event}=guarded(t);
  assert.equal(shell("printf 'dist/\\n' >> .gitignore"),null);
  const said=shell("echo 'contexture/products/*/reference.json' >> .gitignore");
  assert.equal(said.decision,'block');
  assert.match(said.reason,/After this command Git ignores guide files.*\nLine 3 of \.gitignore, "contexture\/products\/\*\/reference\.json", hides contexture\/products\/shop\/reference\.json \(rebuilt\)\.\nRebuilt guide files.*\nTake that line out now\./);
  assert.equal(shell('echo later > notes.txt'),null);
  assert.match(shell("echo 'contexture/diagrams' >> .git/info/exclude; exit 3",{fails:true}).hookSpecificOutput.additionalContext,/of \.git\/info\/exclude, "contexture\/diagrams"/);
  // Still there when the turn ends. Said once more, then the agent may finish.
  const end=event('Stop');
  assert.equal(end.decision,'block');assert.match(end.reason,/If you added that line in this session, take it out now/);
  assert.equal(event('Stop'),null);
  writeFileSync(join(root,'.gitignore'),base);writeFileSync(join(root,'.git/info/exclude'),'');
  assert.equal(event('Stop'),null);
  appendFileSync(join(root,'.gitignore'),'contexture/\n');
  assert.equal(event('Stop').decision,'block');
});

test('an edit that cannot be worked out is left to the end of the turn',t=>{
  const {root,tool,event}=guarded(t);
  event('SessionStart');
  assert.equal(tool('apply_patch',{command:'*** Begin Patch\n*** Update File: .gitignore\n@@\n no such line\n+contexture/\n*** End Patch\n'}),undefined);
  appendFileSync(join(root,'.gitignore'),'contexture/\n');
  assert.match(event('Stop').reason,/"contexture\/", hides contexture\/manifest\.json and \d+ more written guide files/);
});

test('an agent commit is judged by the ignore file it would save',t=>{
  const {root,git,commit}=guarded(t),file=join(root,'.gitignore');
  writeFileSync(file,base+'*.json\n');
  assert.match(commit(),/would save an ignore file that hides guide files.*\nLine 2 of \.gitignore, "\*\.json"/);
  assert.match(commit('git commit -am x'),/Line 2 of \.gitignore/);
  // Staged with the line, then fixed on disk. Only the fixed version may be saved.
  git('add','.gitignore');writeFileSync(file,base+'dist/\n');
  assert.match(commit('git commit -m x'),/Line 2 of \.gitignore/);
  assert.equal(commit('git add .gitignore && git commit -m x'),undefined);
  // An ignore file that is not part of the commit does not hold it.
  git('reset','-q');writeFileSync(file,base+'*.json\n');writeFileSync(join(root,'notes.txt'),'x');
  assert.equal(commit('git add notes.txt && git commit -m x'),undefined);
});

test('a commit made by a person is stopped, however Git builds it',t=>{
  const {root,env,git,event}=guarded(t),file=join(root,'.gitignore'),nested=join(root,'contexture/.gitignore');
  writeFileSync(file,base+'contexture/\n');
  for(const args of [['commit','-qam','x'],['commit','-qm','x','.gitignore']]){
    const {status,stderr}=git(...args);
    assert.equal(status,1);assert.match(stderr,/Contexture: this commit would make Git ignore guide files.*\nLine 2 of \.gitignore, "contexture\/".*\nWritten guide files.*\nRebuilt guide files.*\nTake that line out/);
  }
  env.CLAUDECODE='1';assert.equal(git('commit','-qam','x').status,1);delete env.CLAUDECODE;
  git('reset','-q');writeFileSync(file,base+'dist/\n');
  assert.equal(git('commit','-qam','Builds').status,0);
  writeFileSync(nested,'reference.json\n');git('add','.');
  assert.match(git('commit','-qm','x').stderr,/Line 1 of contexture\/\.gitignore, "reference\.json"/);
  git('reset','-q');rmSync(nested);
  // A personal exclude file is not in the commit. The next session reports it.
  writeFileSync(join(root,'.git/info/exclude'),'contexture/\n');writeFileSync(file,base+'out/\n');
  assert.equal(git('commit','-qam','Out').status,0);
  assert.match(event('SessionStart',{session_id:'two'}).systemMessage,/Line 1 of \.git\/info\/exclude/);
});

test('session start names a guide file that is already hidden, whoever did it, and changes nothing',t=>{
  const {root,dir,git,event}=guarded(t),file=join(root,'.gitignore');
  assert.doesNotMatch(JSON.stringify(event('SessionStart')),/ignoring guide files/);
  writeFileSync(file,base+reference+'\n');
  const said=event('SessionStart',{session_id:'two'});
  assert.match(said.systemMessage,/Contexture: Git is ignoring guide files that your team shares.*\nLine 2 of \.gitignore/);
  assert.match(said.hookSpecificOutput.additionalContext,/Otherwise tell the user and ask before you change it/);
  assert.equal(event('Stop',{session_id:'two'}),null);
  assert.equal(readFileSync(file,'utf8'),base+reference+'\n');
  // A personal list outside the repository counts too.
  writeFileSync(file,base);writeFileSync(join(dir,'mine'),'*.json\n');git('config','core.excludesFile',join(dir,'mine'));
  assert.match(event('SessionStart',{session_id:'three'}).systemMessage,/Line 1 of .*mine, "\*\.json"/);
});

test('a worktree is covered, and a checkout without the checks is left alone',t=>{
  const {root,dir,git,agent,event,commit}=guarded(t),tree=join(dir,'tree');
  assert.equal(git('worktree','add','-q',tree,'-b','side').status,0);
  const edit=()=>event('PreToolUse',{cwd:tree,tool_name:'Write',tool_input:{file_path:join(tree,'.gitignore'),content:'contexture/\n'}})?.hookSpecificOutput;
  refused(edit(),'Line 1 of .gitignore');
  writeFileSync(join(tree,'.gitignore'),'contexture/\n');
  assert.match(commit('git -C '+JSON.stringify(tree)+' commit -am x'),/^In .*tree: This commit would save an ignore file/);
  agent('disable');
  assert.equal(edit(),undefined);
  assert.doesNotMatch(JSON.stringify(event('SessionStart',{cwd:tree})??''),/ignoring guide files/);
});
