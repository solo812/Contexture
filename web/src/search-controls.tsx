import {ArrowDownAZ, RotateCcw} from 'lucide-react';
import {choices,fields,labels,orders,type Field,type Order,type SearchIndex,type Selection} from './search-fields';

export function SearchControls({index,selection,change}:{
  index:SearchIndex;selection:Selection;change:(value:Selection)=>void;
}){
  const {criteria,sort}=selection;
  function set(key:Field,value:string) {
    const next={...criteria};
    if(value)next[key]=value;else delete next[key];
    change({...selection,criteria:next});
  }
  return <div className="structured-search" role="group" aria-label="Filter and sort">
    {fields.map(key=>{
      const options=choices(index,criteria,key);
      const missing=!options.length || options.length===1 && options[0][0]==='?' && !criteria[key];
      return <label key={key} data-chosen={Boolean(criteria[key])}>{labels[key]}
        <select title={options.find(([value])=>value===criteria[key])?.[1].label} disabled={missing} value={criteria[key]||''} onChange={e=>set(key,e.target.value)}>
          <option value="">{missing?'Unspecified':'All'}</option>
          {options.map(([value,{label,count}])=><option key={value} value={value} disabled={!count}>{label} ({count})</option>)}
        </select>
      </label>;
    })}
    <label><span><ArrowDownAZ size={13}/> Sort by</span>
      <select value={sort||'rank'} onChange={e=>change({...selection,sort:e.target.value as Order})}>
        {Object.entries(orders).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    {(Object.values(criteria).some(Boolean)||sort && sort!=='rank') &&
      <button className="text-button" type="button" onClick={()=>change({criteria:{}})}><RotateCcw size={13}/> Reset</button>}
  </div>;
}
