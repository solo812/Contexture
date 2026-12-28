// Say when the guide, this plugin and the local service are on different versions.
// Each part can move alone, and nothing here moves one. It only says which is behind.
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {read,sha} from './apply.mjs';
import {pluginVersion} from './release.mjs';

const pair=/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const short=release=>release.split('.').slice(0,2).join('.');
const cli=version=>'npx -y @solo812/contexture@'+version+'.0 ';

// One line, or nothing when both match. A guide from before versions says nothing about its own.
// How the guide moves depends on how this checkout was installed, which serviceRecord knows.
export function guideDrift(manifest,{released,registered}={},release=pluginVersion()){
  const guide=manifest?.schemaVersion,plugin=short(release);
  if(!pair.test(guide??'')||guide===plugin)return '';
  const differ='Contexture versions differ. This guide is on '+guide+' and the installed plugin is '+plugin+', so ';
  if(guide.localeCompare(plugin,'en',{numeric:true})>0)return differ+'the plugin needs an update. Run "'+cli(guide)+'up" from the checkout root, or "./contexture.rebuild.sh --plugins-only" if you build Contexture from source. Then start a new session.';
  const source='node CONTEXTURE_SOURCE/distribution/manage.mjs ',own=registered&&!released;
  return differ+'the guide needs an upgrade. From the checkout root preview it with "'+(own?source+'plan ':cli(plugin)+'migrate --dry-run ')+plugin+'", then run "'+(own?source+'migrate ':cli(plugin)+(released?'update ':'install '))+plugin+'"'+
    (own?', where CONTEXTURE_SOURCE is your Contexture source checkout':'')+'. The upgrade changes shared guide files, so agree on it with the team.';
}

// What this computer recorded about the service for one checkout. Files only, no process.
export function serviceRecord(root,env=process.env){
  const config=join(env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture'),key=sha(root).slice(0,24);
  const saved=folder=>{try{return read(join(config,folder,key+'.json'))}catch{return null}};
  const release=saved('deployments'),hosting=saved('hosting');
  return {registered:!!release||!!hosting||existsSync(join(config,'ports',key)),released:!!release,
    ...(pair.test(release?.version??'')?{version:release.version}:{})};
}
// The portal and the approval pages come from this service, so say what stops working.
export function serviceDrift({portal,version,released},manifest,answered){
  const port=new URL(portal).port,guide=pair.test(manifest.schemaVersion??'')?manifest.schemaVersion:'';
  const fix=released?'"'+cli(guide||short(pluginVersion()))+'up" from the checkout root':'"./contexture.rebuild.sh" from the Contexture source, with CONTEXTURE_HOST_ROOT set to this checkout';
  const why=answered?'The local Contexture service on port '+port+' does not accept this guide’s version'+(guide?' ('+guide+')':'')+'. The service has to be the same version as the guide.':
    'The local Contexture service on port '+port+' is not answering.'+(version&&guide&&version!==guide?' It was installed as '+version+' and this guide is on '+guide+', so it cannot start.':
      guide?' This guide is on '+guide+'. A service built for another version stops as soon as it starts.':'');
  return why+' The portal and approval pages cannot open until it runs. To start or rebuild it run '+fix+'. Use the local guide until then.';
}
