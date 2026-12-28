// Release folders are local downloads, so Contexture's own ignore line hides them. The
// conversion_errors folder inside one is shared work and has to reach Git.
const older='/[0-9]*.[0-9]*/';
const current=['/[0-9]*.[0-9]*/*','!/[0-9]*.[0-9]*/conversion_errors/'];
const file='.gitignore';
export const ignoreText='# Local Contexture releases. Conversion errors are shared with the team.\n'+current.join('\n')+'\n';
// Only the exact line Contexture wrote is replaced. Every other line belongs to the team.
const has=guide=>guide.exists(file)&&guide.text(file).split(/\r?\n/).includes(older);

export default {
  changes:'contexture/.gitignore keeps release downloads out of Git and lets conversion errors in.',
  writes:[file],
  outdated:{guide:guide=>has(guide)?[file]:[]},
  up:{guide(guide){
    if(has(guide))guide.write(file,guide.text(file).split('\n').flatMap(line=>line.replace(/\r$/,'')===older?current:[line]).join('\n'));
  }},
  down:{guide(guide){
    if(!guide.exists(file))return;
    const text=guide.text(file),next=text.replace(current.join('\n'),()=>older);
    if(next!==text)guide.write(file,next);
  }}
};
