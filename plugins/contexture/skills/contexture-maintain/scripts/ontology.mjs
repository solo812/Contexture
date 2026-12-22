// Typed relationships, constraints and vocabulary for guide records.
// The shared definition lives in ../ontology.json. src/ontology.rs implements
// the same rules for the service; tests/ontology.test.mjs keeps them in step.
import {existsSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';

export const definitionPath=join(dirname(fileURLToPath(import.meta.url)),'..','ontology.json');
const base=JSON.parse(readFileSync(definitionPath,'utf8'));
const severities=new Set(['warning','error']);
const retired=r=>/^(retired|archived)$/i.test(String(r?.fields?.Lifecycle||'').trim());
const kindOf=id=>String(id).split(':')[0];

// A team file may add constraints. It cannot remove or redefine relations.
export function teamConstraints(value){
  if(value==null)return [];
  if(value.format!=='contexture-ontology/1'||!Array.isArray(value.constraints??[]))
    throw new Error('contexture/ontology.json needs format contexture-ontology/1 and a constraints array');
  const known=new Set(base.relations.flatMap(r=>[r.key,r.inverse]));
  return (value.constraints??[]).map((c,i)=>{
    const where=`contexture/ontology.json constraint ${i+1}`;
    if(typeof c?.id!=='string'||!/^[a-z0-9-]+$/.test(c.id))throw new Error(where+' needs a lowercase id');
    if(!base.kinds[c.kind])throw new Error(`${where} names unknown kind ${c.kind}`);
    if(!known.has(c.relation))throw new Error(`${where} names unknown relation ${c.relation}`);
    if(c.min==null&&c.max==null)throw new Error(where+' needs min or max');
    for(const n of [c.min,c.max])if(n!=null&&!(Number.isInteger(n)&&n>=0))throw new Error(where+' min and max must be whole numbers');
    if(!severities.has(c.severity??'warning'))throw new Error(where+' severity must be warning or error');
    return {...c,severity:c.severity??'warning',message:String(c.message??''),team:true};
  });
}

export function readTeam(handbook){
  const path=join(handbook,'ontology.json');
  return existsSync(path)?teamConstraints(JSON.parse(readFileSync(path,'utf8'))):[];
}

export function ontology(extra=[]){
  const byKey=new Map();
  for(const r of base.relations){
    byKey.set(r.key,{relation:r,forward:true});
    if(r.inverse!==r.key)byKey.set(r.inverse,{relation:r,forward:false});
  }
  return {...base,byKey,constraints:[...base.constraints,...extra]};
}

const allows=(list,kind)=>list.includes('*')||list.includes(kind);
export function permits(relation,from,to){
  return allows(relation.from,from)&&allows(relation.to,to)&&(!relation.sameKind||from===to);
}

// One relation per line: "<relation> <kind:key>". Blank lines are ignored.
export function parseRelations(text){
  const rows=[],errors=[];
  String(text??'').split('\n').forEach((raw,i)=>{
    const line=raw.trim();
    if(!line)return;
    const m=/^([a-z][a-z-]*)\s+([a-z][a-z-]*:[^\s]+)$/.exec(line);
    if(m)rows.push({key:m[1],target:m[2]});
    else errors.push(`line ${i+1} must read "<relation> <kind:key>"`);
  });
  return {rows,errors};
}

export function formatRelations(rows){return rows.map(r=>`${r.key} ${r.target}`).join('\n')}

function edgeFor(o,source,{key,target}){
  const hit=o.byKey.get(key);
  if(!hit)return {error:`unknown relation "${key}"`};
  const [from,to]=hit.forward?[source,target]:[target,source];
  if(!permits(hit.relation,kindOf(from),kindOf(to)))
    return {error:`"${key}" cannot connect ${kindOf(source)} to ${kindOf(target)}`};
  return {edge:{from,to,relation:hit.relation.key}};
}

// The single relation two kinds allow, ignoring the catch-all, or related-to.
export function infer(o,a,b){
  const found=[];
  for(const r of o.relations){
    if(r.key==='related-to'||r.sameKind)continue;
    if(permits(r,kindOf(a),kindOf(b)))found.push({from:a,to:b,relation:r.key});
    if(a!==b&&permits(r,kindOf(b),kindOf(a)))found.push({from:b,to:a,relation:r.key});
  }
  return found.length===1?found[0]:{from:a,to:b,relation:'related-to'};
}

// Errors for one record's Relations field, given a lookup of existing records.
export function checkRecord(record,exists,o=ontology()){
  const {rows,errors}=parseRelations(record?.fields?.Relations);
  const out=errors.slice();
  const links=new Set(record?.links??[]);
  for(const row of rows){
    if(row.target===record.id){out.push(`${row.key} cannot point to the record itself`);continue}
    if(!exists(row.target)){out.push(`${row.target} does not exist`);continue}
    const {error}=edgeFor(o,record.id,row);
    if(error)out.push(error);
    else if(!links.has(row.target))out.push(`${row.target} must also be listed in links`);
  }
  return out.map(message=>({id:record.id,code:'invalid-relation',severity:'error',message}));
}

export function graph(records,o=ontology()){
  const live=records.filter(r=>!retired(r));
  const byId=new Map(live.map(r=>[r.id,r]));
  const edges=new Map(),errors=[];
  const pair=(a,b)=>a<b?a+'\n'+b:b+'\n'+a;
  const typed=new Set();
  const add=(edge,origin,source)=>{
    const k=edge.from+'\n'+edge.relation+'\n'+edge.to;
    if(!edges.has(k))edges.set(k,{...edge,origin,source});
  };
  for(const r of live){
    errors.push(...checkRecord(r,id=>byId.has(id),o));
    for(const row of parseRelations(r.fields?.Relations).rows){
      if(row.target===r.id||!byId.has(row.target))continue;
      const {edge}=edgeFor(o,r.id,row);
      if(!edge)continue;
      add(edge,'authored',r.id);
      typed.add(pair(edge.from,edge.to));
    }
  }
  // A link listed on both sides is one connection.
  const linked=new Set(typed);
  for(const r of live)for(const l of r.links??[]){
    if(l===r.id||!byId.has(l)||linked.has(pair(r.id,l)))continue;
    linked.add(pair(r.id,l));
    const edge=infer(o,r.id,l);
    add(edge,edge.relation==='related-to'?'link':'inferred',r.id);
  }
  const labels=new Map(o.relations.map(r=>[r.key,r]));
  const list=[...edges.values()].map(e=>({...e,label:labels.get(e.relation).label,inverseLabel:labels.get(e.relation).inverseLabel}))
    .sort((a,b)=>a.from.localeCompare(b.from)||a.relation.localeCompare(b.relation)||a.to.localeCompare(b.to));
  return {edges:list,errors};
}

// How many edges a record has under a relation key, read from its side.
export function perspective(edges,id,key,o=ontology()){
  const hit=o.byKey.get(key);
  if(!hit)return 0;
  const rel=hit.relation.key;
  const symmetric=hit.relation.key===hit.relation.inverse;
  return edges.filter(e=>e.relation===rel&&(
    symmetric?(e.from===id||e.to===id):hit.forward?e.from===id:e.to===id)).length;
}

const words=value=>String(value??'').split(/[\n,]/).map(s=>s.trim()).filter(Boolean);
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const mentions=(text,word)=>new RegExp(`(^|[^\\p{L}\\p{N}])${escape(word)}(e?s)?(?=$|[^\\p{L}\\p{N}])`,'iu').test(text);

export function vocabulary(records,o=ontology()){
  const live=records.filter(r=>!retired(r));
  const terms=live.filter(r=>r.kind==='term');
  const findings=[];
  for(const t of terms){
    for(const field of o.terms.required)if(!String(t.fields?.[field]??'').trim())
      findings.push({id:t.id,code:'term-missing-definition',severity:'error',message:`${t.title||t.id} has no ${field}.`});
  }
  for(const r of live){
    if(r.kind==='term')continue;
    if(r.kind==='business-rule'){
      for(const [field,value] of [['Title',r.fields?.Title||r.title],['Canonical text',r.fields?.['Canonical text']||r.summary]]){
        const word=o.terms.implementation.find(w=>mentions(String(value??''),w));
        if(!word)continue;
        findings.push({id:r.id,code:'technical-rule-wording',severity:'warning',word,field,
          message:`Check “${word}”. Say who is affected, when the rule applies and what happens. Keep technical details in Implementation.`});
        break;
      }
    }
    for(const t of terms)for(const word of words(t.fields?.Avoid)){
      const field=o.terms.scanned.find(f=>mentions(String(r.fields?.[f]??''),word));
      if(field)findings.push({id:r.id,code:'avoided-wording',severity:'warning',term:t.id,word,field,
        message:`${field} says "${word}". The glossary prefers "${t.title}".`});
    }
  }
  return findings;
}

export function constraints(records,edges,o=ontology()){
  const findings=[];
  for(const r of records){
    // Generated records are scanner leads, not authored claims about the product.
    if(retired(r)||r.generated===true)continue;
    for(const c of o.constraints){
      if(c.kind!==r.kind)continue;
      const n=perspective(edges,r.id,c.relation,o);
      if(c.min!=null&&n<c.min||c.max!=null&&n>c.max)
        findings.push({id:r.id,code:'constraint',constraint:c.id,severity:c.severity,team:!!c.team,count:n,message:c.message||`${c.relation} ${c.min!=null?'at least '+c.min:'at most '+c.max}`});
    }
  }
  return findings;
}

// Terms that share a name or alias across products but are defined differently.
export function conflicts(products){
  const seen=new Map(),out=[];
  const norm=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
  for(const [product,records] of Object.entries(products))for(const t of records.filter(r=>r.kind==='term'&&!retired(r))){
    for(const name of new Set([t.title,...words(t.fields?.Aliases)].map(norm))){
      const prior=seen.get(name);
      const definition=norm(String(t.fields?.Definition??''));
      if(!prior){seen.set(name,{product,id:t.id,definition});continue}
      if(prior.product!==product&&prior.definition!==definition)
        out.push({code:'term-conflict',severity:'warning',name,a:{product:prior.product,id:prior.id},b:{product,id:t.id},
          message:`"${name}" means different things in ${prior.product} and ${product}.`});
    }
  }
  return out;
}

export function analyze(records,extra=[]){
  const o=ontology(extra);
  const {edges,errors}=graph(records,o);
  const findings=[...errors,...constraints(records,edges,o),...vocabulary(records,o)];
  return {edges,findings};
}
