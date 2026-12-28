// Reads contexture/diagrams the way the offline page does: its own scope and script list,
// and the files beside it.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
import {linkFiles} from '../../plugins/contexture/skills/contexture-maintain/scripts/solution-files.mjs';

export function savedDiagrams(root){
  const dir=join(root,'contexture/diagrams'),page=readFileSync(join(dir,'solution.html'),'utf8');
  const scope=JSON.parse(/<script type="application\/json" id="scope">([^]*?)<\/script>/.exec(page)[1]);
  const scripts=[...page.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]),contexture=[];
  const context=vm.createContext({contexture});
  for(const name of scripts)vm.runInContext(readFileSync(join(dir,name),'utf8'),context);
  const files=[],records=[];
  for(const [header,...rows] of JSON.parse(JSON.stringify(contexture)))(header.guide===undefined?files:records).push(...rows);
  const within=(path,roots)=>roots.some(folder=>folder==='.'||path.startsWith(folder+'/'));
  // The graph of every product, or of one as the portal shows it.
  const graph=product=>linkFiles(product?{...scope,products:[product],roots:scope.roots[product],files:files.filter(f=>within(f.path,scope.roots[product])),
    records:records.filter(r=>r.product===product)}:{...scope,files,records});
  return {page,scope,scripts,files,records,graph};
}
