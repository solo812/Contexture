// Embedded into every plugin manifest so clients need no plugin-root substitutions.
// Use this checkout's own API container, then a native build, then say what to do.
const {execFileSync,spawnSync}=require('node:child_process');
const {existsSync,realpathSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {homedir}=require('node:os');
const {join}=require('node:path');
const output=(cmd,args)=>execFileSync(cmd,args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
function container(){
  try{
    const root=realpathSync(output('git',['rev-parse','--show-toplevel']));
    const worktree='local-'+createHash('sha256').update(root).digest('hex').slice(0,24);
    const id=output('docker',['ps','--filter','label=com.contexture.worktree='+worktree,
      '--filter','label=com.docker.compose.service=api','--format','{{.ID}}']);
    return /^[a-f0-9]{12,64}$/.test(id)?id:null;
  }catch{return null}
}
const id=container(),native=process.env.CONTEXTURE_BIN||join(homedir(),'.config/contexture/bin/contexture');
if(!id&&!existsSync(native)){
  console.error('Contexture is not running for this checkout. Run npx @solo812/contexture up from its Git root, then reconnect.');
  process.exit(1);
}
const token=process.env.CONTEXTURE_TOKEN?['-e','CONTEXTURE_TOKEN']:[];
const result=id?spawnSync('docker',['exec','-i',...token,id,'contexture','mcp'],{stdio:'inherit'}):
  spawnSync(native,['mcp'],{stdio:'inherit'});
if(result.error)throw result.error;
process.exitCode=result.status??1;
