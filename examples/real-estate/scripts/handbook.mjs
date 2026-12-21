import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {entry,sha} from '../../../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {glossary,policies} from './policies.mjs';

const testPath='shared/tests/market.test.mjs';
const scenarios={
  'SOURCE-01':['A one-dollar price suggestion for H001','Read H001 from the API','The reviewed $567,000 price remains.'],
  'SOURCE-02':['A feed-only home H999','List current homes','H999 is absent.'],
  'LIST-01':['The seed catalog','Read all listings','There are 100 distinct identifiers.'],
  'SEARCH-01':['The seven Woodland Way listings','Search with mixed case and spaces','Only the seven matching IDs appear in catalog order.'],
  'SORT-01':['The seed catalog','Sort low to high','Every asking price is at least the preceding price.'],
  'HOME-01':['H001 listed on June 10','Read it on June 12','Its age is two days.'],
  'MEDIA-01':['The seed catalog','Read the media arrays','Every listing references three photos.'],
  'OPEN-01':['The June weekend events','Request open houses','Exactly 34 homes appear and each has an event.'],
  'TOUR-01':['A reviewed listing','Ask for the slot exactly 24 hours away','The request succeeds with HTTP 200.'],
  'TOUR-02':['A reviewed listing','Ask for the slot 23 hours away','The server rejects it with HTTP 422.'],
  'TOUR-03':['An incoming listing absent from the catalog','Ask for a tour one day away','The server returns HTTP 404.'],
  'LEGACY-01':['An existing Classic bookmark','Open /classic','The page returns HTTP 200.'],
  'LEGACY-02':['An existing API client','Read both listing endpoints','The returned data is identical.'],
  'LEGACY-03':['The public home page','Inspect the navigation','No link targets /classic.']
};
const screens = [
  ['market','/','Homes for sale',['list','search','sort','open','saved']],
  ['detail','/homes/:id','Home details',['home','media','open','tour','saved']],
  ['classic','/classic','Classic listings',['legacy','list','search','sort','saved']]
];
const pad=n=>String(n).padStart(2,'0');
// Terms a statement mentions by name or alias, as typed uses-term relations.
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const said=(text,word)=>new RegExp('(^|[^\\p{L}\\p{N}])'+escape(word)+'(e?s)?(?=$|[^\\p{L}\\p{N}])','iu').test(text);
const termsIn=text=>Object.entries(glossary).filter(([,t])=>[t.title,...t.aliases].some(w=>said(text,w))).map(([k])=>'term:'+k);
const relations=(...rows)=>rows.flat().filter(Boolean).join('\n');

export function save(path,data){
  mkdirSync(dirname(path),{recursive:true});
  writeFileSync(path,typeof data==='string'?data:JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}

export function seed(root,product){
  const app='apps/'+product+'/';
  const source=name=>name.startsWith('shared/')?name:app+(product==='node'?'api/'+name+'.mjs':name+'.py');
  const tests=readFileSync(join(root,testPath),'utf8').split('\n');
  const evidence=(path,role,line=1)=>({path,role,line,sha256:sha(readFileSync(join(root,path)))});
  const write=(r,proof=[])=>save(join(root,'contexture/products',product,r.kind+'s',r.key+'.json'),{...r,evidence:proof});
  for(const [key,p] of Object.entries(policies)){
    const feature='feature:'+key, operation='operation:'+key;
    const common={Owner:p.team,'Business area':p.team,Roles:'Buyer'};
    const routes=screens.filter(s=>s[3].includes(key));
    const related=(p.related||[]).map(k=>'feature:'+k);
    const sourcePath=source(p.source);
    const files=[...new Set([sourcePath,source('server'),'shared/market.mjs',
      ...routes.map(s=>s[0]==='detail'?'shared/home.html':'shared/search.html')])];
    const proof=files.map((file,i)=>evidence(file,i===0?'Primary implementation':'Related consumer'));
    const rules=p.rules.map((_,i)=>'business-rule:'+key+'-'+pad(i+1));
    write(entry('feature',key,p.title,p.description,[operation,...related,...rules],
      {...common,Files:files.join('\n'),Relations:relations(related.map(f=>'depends-on '+f))}),proof);
    write(entry('operation',key,p.action,p.description,[feature,...rules,...routes.map(s=>'screen:'+s[0])],
      {...common,Scope:feature,Relations:relations('has-feature '+feature,routes.map(s=>'appears-on screen:'+s[0])),'Business steps':p.rules.slice(0,3).map(r=>r[1]).join('\n'),
        'Source excerpts':JSON.stringify([{title:p.title,path:sourcePath,line:1,start:1,
          end:Math.min(12,readFileSync(join(root,sourcePath),'utf8').trimEnd().split('\n').length),
          code:readFileSync(join(root,sourcePath),'utf8').trimEnd().split('\n').slice(0,12).join('\n'),digest:proof[0].sha256}])}),proof);
    p.rules.forEach(([title,summary],i)=>{
      const rid=key+'-'+pad(i+1), code=rid.toUpperCase(),scenario=scenarios[code];
      const links=[feature,operation];
      const fields={...common,'Rule ID':code,Scope:feature,Authority:'Oceanside Realty demonstration policy',
        'Implemented in':files.join('\n'),'Verification status':'Example expectation. Check implementation and run evidence separately.'};
      if(scenario){
        const start=tests.findIndex(line=>line.startsWith("test('"+code+" "));
        const line=tests.findIndex((text,n)=>n>start && text.trim().startsWith('assert.'))+1;
        if(start<0||!line||line>start+5)throw Error('Missing assertion for '+code);
        const [given,when,then]=scenario;
        const name=tests[start].split("'")[1];
        const criterion={key:rid,rule:rules[i],level:'Integration',setup:given,then,
          path:testPath,line,end:line,assertion:tests[line-1].trim()};
        write(entry('test',rid,name,then,[feature,operation,rules[i]],{
          Relations:'verifies '+rules[i],Given:given,When:when,Criteria:JSON.stringify([criterion]),Execution:'No recorded run.'
        }),[evidence(testPath,'HTTP contract',line)]);
        links.push('test:'+rid);
        fields.Tests=testPath+' · '+name;
      }
      if(i===0 && p.prior){
        // Cover the API, its caller and the form. Leave shared presentation open.
        const open=files.filter(f=>['shared/market.mjs','shared/search.html'].includes(f));
        fields['Protected paths']=[sourcePath,...open.map(f=>'!'+f)].join('\n');
        fields.Rationale=p.reason;
        links.push('decision:'+key);
        write(entry('decision',key,title,p.reason,[feature,rules[i]],{
          ...common,Status:'Simulation',Previous:p.prior,Decision:summary
        }));
      }
      fields.Relations=relations('governs '+feature,'governs '+operation,
        links.includes('decision:'+key)&&'decided-by decision:'+key,termsIn(title+' '+summary).map(t=>'uses-term '+t));
      const rule=entry('business-rule',rid,title,summary,links,fields);
      if(fields.Rationale){
        rule.version=2;
        rule.history=[
          {version:1,action:'create',actor:'Sample editor',at:'2026-05-10T10:00:00Z',
            field:'Canonical text',previous:'',value:p.prior,reason:'Simulated initial policy'},
          {version:2,action:'edit',actor:'Sample editor',at:'2026-06-01T16:00:00Z',
            field:'Canonical text',previous:p.prior,value:summary,reason:p.reason}
        ];
      }
      write(rule,[proof[0]]);
    });
  }
  for (const [key,route,title,keys] of screens){
    write(entry('screen',key,title,keys.map(k=>policies[k].action).join(' · '),
      keys.flatMap(k=>['feature:'+k,'operation:'+k]),{Route:route,'Business area':'Buyer experience',
        Relations:relations(keys.map(k=>'shows feature:'+k))}));
  }
  for (const [key,t] of Object.entries(glossary)){
    write(entry('term',key,t.title,t.definition,[],{Aliases:t.aliases.join('\n'),Avoid:(t.avoid||[]).join('\n'),
      'Code names':t.code.join('\n'),'Business area':t.area,Relations:relations(t.broader&&'broader term:'+t.broader)}));
  }
}

export function routes(){
  return Object.fromEntries(screens.map(([key,route,title,keys])=>[route,[
    {id:'screen:'+key,kind:'screen',title},
    ...keys.filter(k=>!['legacy','sort'].includes(k)).map(k=>{
      const p=policies[k];
      const placement=({home:'listing',list:'listing',media:'gallery'})[k]||k;
      const coverage=Object.entries(scenarios).filter(([id])=>id.startsWith(k.toUpperCase()+'-')&&!id.endsWith('-01'))
        .map(([,s])=>({level:'Integration',assertion:s[1]+'. '+s[2]}));
      return {kind:'business-rule',id:'business-rule:'+k+'-01',placement,title:p.rules[0][0],
        note:p.rules[0][1],coverage,
        trace:k==='tour'?[{layer:'UI',step:'Choose a listing and requested time.'},
          {layer:'API',step:'Check reviewed inventory and the 24-hour boundary.'},
          {layer:'API',branch:'no',step:'Explain a rejected slot without sending a request to an agent.'}]:[]};
    })
  ]]));
}
