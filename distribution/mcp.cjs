// Embedded into release manifests so clients need no plugin-root substitutions.
const {execFileSync,spawnSync}=require('node:child_process');
const {realpathSync}=require('node:fs');
const {createHash}=require('node:crypto');
const output=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8'}).trim();
const root=realpathSync(output('git',['rev-parse','--show-toplevel']));
const worktree='local-'+createHash('sha256').update(root).digest('hex').slice(0,24);
const id=output('docker',['ps','--filter','label=com.contexture.worktree='+worktree,
  '--filter','label=com.docker.compose.service=api','--format','{{.ID}}']);
if(!/^[a-f0-9]{12,64}$/.test(id))throw Error('Start exactly one Contexture API for this checkout');
const args=['exec','-i'];
if(process.env.CONTEXTURE_TOKEN)args.push('-e','CONTEXTURE_TOKEN');
const result=spawnSync('docker',[...args,id,'contexture','mcp'],{stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
