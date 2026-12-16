// Check the public registry without credentials. Confirm the registry serves the exact CI tarball.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

export async function waitForPackage(name,version,bytes,{request=fetch,attempts=240,pause=sleep}={}){
  const url='https://registry.npmjs.org/'+encodeURIComponent(name)+'/'+version;
  const integrity='sha512-'+createHash('sha512').update(bytes).digest('base64');
  console.log('Awaiting '+name+'@'+version+' with integrity '+integrity);
  for(let i=0;i<attempts;i++){
    const response=await request(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
    if(response.ok){
      const pkg=await response.json();
      if(pkg.name!==name||pkg.version!==version||pkg.dist?.integrity!==integrity)
        throw Error('Published package does not match the tested tarball');
      console.log('Verified public npm tarball integrity.');
      return;
    }
    if(response.status!==404&&response.status!==429&&response.status<500)
      throw Error('Cannot check npm publication: HTTP '+response.status);
    if(i+1<attempts)await pause(15000);
  }
  throw Error('Timed out waiting for npm publication. Check the registry before retrying.');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {name,version}=JSON.parse(readFileSync('distribution/cli/package.json','utf8'));
  await waitForPackage(name,version,readFileSync(process.argv[2]));
}
