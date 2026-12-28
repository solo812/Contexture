// Since 1.10 a rule is locked only when its own record says "Locked": "yes". This removes
// every lock the older system kept: the lock entries in each product's index.json, the
// copy beside the checkout, and the business_protections lists. A rule that names
// protected files would count as locked by default, so it gets "Locked": "no". Nobody
// upgrades into a lock they did not choose. An owner locks a rule again in Contexture
// or with contexture lock. Rule history stays exactly as written.
const lists=['business_protections.yaml','business_protections_declined.yaml'];
const index=product=>'products/'+product+'/index.json';
const folder=product=>'products/'+product+'/business-rules';
const named=record=>typeof record?.fields?.['Protected paths']==='string'&&
  record.fields['Protected paths'].split('\n').some(line=>line.trim()&&!line.trim().startsWith('!'));
const unset=record=>record?.kind==='business-rule'&&record.generated!==true&&named(record)&&
  !(typeof record.fields.Locked==='string'&&record.fields.Locked.trim());
function rules(guide,product){
  if(!guide.exists(folder(product)))return [];
  return guide.list(folder(product)).filter(name=>name.endsWith('.json')).map(name=>folder(product)+'/'+name)
    .map(path=>{try{return [path,guide.read(path)]}catch{return [path,null]}});
}

export default {
  changes:'Old rule locks are removed. A rule is locked only when its record says "Locked": "yes". Rules that were locked before are unlocked. Lock them again in Contexture if you still want them locked.',
  writes:lists,
  outdated:{
    guide:guide=>[
      ...lists.filter(file=>guide.exists(file)),
      ...guide.products.flatMap(product=>[
        ...(guide.exists(index(product))&&guide.read(index(product)).rule_locks!==undefined?[index(product)]:[]),
        ...rules(guide,product).filter(([,record])=>unset(record)).map(([path])=>path)])],
    private:({value})=>value?.rule_locks!==undefined
  },
  up:{
    guide(guide){
      for(const file of lists)if(guide.exists(file))guide.remove(file);
      for(const product of guide.products){
        if(guide.exists(index(product))){
          const {rule_locks,...rest}=guide.read(index(product));
          if(rule_locks!==undefined)guide.write(index(product),rest);
        }
        for(const [path,record] of rules(guide,product))
          if(unset(record))guide.write(path,{...record,fields:{...record.fields,Locked:'no'}});
      }
    },
    private({value}){
      if(value&&typeof value==='object')delete value.rule_locks;
      return value;
    }
  },
  // Removed for good, like the passcodes. After a downgrade an owner locks rules again.
  down:{guide(){},private:({value})=>value}
};
