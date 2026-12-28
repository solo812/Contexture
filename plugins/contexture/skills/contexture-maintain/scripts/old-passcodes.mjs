// Before 1.10 each computer kept a copy of every register of approval passcodes it saw.
// The upgrade erases the shared register. This erases the copies, for every project here.
import {lstatSync,readdirSync,rmdirSync,rmSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';

export function eraseOldPasscodes(config=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture')){
  const dir=join(config,'agents/approvers');
  if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory())return 0;
  const copies=readdirSync(dir).filter(name=>/^[a-f0-9]{64}\.json$/.test(name));
  for(const name of copies)rmSync(join(dir,name),{force:true});
  if(!readdirSync(dir).length)rmdirSync(dir);
  return copies.length;
}
