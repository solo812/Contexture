import {pathToFileURL} from 'node:url';
import {read,compare,version} from '../migrations/engine.mjs';

export function requireNewer(candidate,source,existing){
  version(candidate);
  for(const tag of existing){
    // Ignore latest, architecture staging tags and non-release labels.
    const match=/^v?(\d+\.\d+)(?:\.\d+)?$/.exec(tag)??/^release-(\d+\.\d+)\.\d+-[a-f0-9]+$/.exec(tag);
    if(match&&compare(candidate,match[1])<=0)
      throw Error('Contexture '+candidate+' must be newer than '+source+' '+tag);
  }
}

export async function checkPublished(manifest,token,request=fetch){
  if(!token)throw Error('Missing GitHub Actions token');
  const {version:v,npm,images}=manifest;
  version(v);
  async function github(path,extract){
    for(let page=1;;page++){
      const res=await request('https://api.github.com/'+path+'?per_page=100&page='+page,{
        headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(30000)
      });
      if(!res.ok)throw Error('Cannot verify '+path+' HTTP '+res.status);
      const rows=await res.json();
      if(!Array.isArray(rows))throw Error('Unexpected response from '+path);
      requireNewer(v,path,rows.flatMap(extract));
      if(rows.length<100)break;
    }
  }
  await github('repos/solo812/Contexture/tags',row=>row.name);
  await github('repos/solo812/Contexture/releases',row=>row.tag_name);
  const res=await request('https://registry.npmjs.org/'+encodeURIComponent(npm),{
    redirect:'error',signal:AbortSignal.timeout(30000)
  });
  if(res.ok)requireNewer(v,npm,Object.keys((await res.json()).versions));
  else if(res.status!==404)throw Error('Cannot verify npm HTTP '+res.status);
  // Both repositories exist by now because the native jobs pushed SHA tags.
  for(const image of [images.api,images.atlas]){
    const match=/^ghcr\.io\/solo812\/([a-z0-9-]+)$/.exec(image);
    if(!match)throw Error('Invalid release image '+image);
    await github('users/solo812/packages/container/'+match[1]+'/versions',row=>row.metadata.container.tags);
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  await checkPublished(read('manifest.json'),process.env.GH_TOKEN);
  console.log('Release version exceeds all published versions.');
}
