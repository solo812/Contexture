// The offline handoff and the owner portal share this dependency-free renderer.
// All labels, including imported span names, enter the DOM as text.
const levels=['System overview','Workflow','Sequence','Execution','Interfaces'];
const words=s=>s.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ');
const source=n=>n.path+':'+n.line;
const modes={render:'Shows',call:'Calls',await:'Awaits',publish:'Publishes',delivery:'May deliver',spawn:'Starts',return:'Returns',join:'Joins',retry:'Retries'};
const edgeLabel=e=>(e.parallel?'Parallel · ':'')+(e.conditional&&e.mode!=='delivery'?'If taken · ':'')+modes[e.mode];
const oneWay=e=>['spawn','publish','delivery'].includes(e.mode);
const el=(tag,cls,...content)=>{
  const node=document.createElement(tag);
  if(cls)node.className='sd-'+cls;
  node.append(...content);return node;
};
function button(label,action,cls='button'){
  const b=el('button',cls,label);
  b.type='button';b.onclick=action;return b;
}
function badge(n){
  const paths={
    'Data store':'M4 6a8 3 0 1 0 16 0a8 3 0 1 0 -16 0M4 6v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
    'External service':'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M2 12h20M12 2q-9 10 0 20q9 -10 0 -20',
    Queue:'M3 6h18M3 12h14m-4 -4 4 4 -4 4M3 18h18',
    Worker:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M12 6v6l4 3',
    API:'M3 8h17l-5 -5M21 16H4l5 5',
    'Data access':'M3 4h18v6H3zM3 14h18v6H3zM6 7h2M6 17h2'
  };
  const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
  icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
  path.setAttribute('d',paths[n.kind]||'M3 4h18v16H3zM3 9h18M7 6.5h1');icon.append(path);
  return el('span','badge',icon,n.kind);
}

// Iterative traversal, with explicit returns and one-way boundaries. Repeated
// subtrees remain selectable without exponential expansion of a shared DAG.
export function messages(nodes,root){
  const rows=[],seen=new Set(),stack=[{to:root.id}];
  while(stack.length){
    const e=stack.pop(),n=nodes[e.to];
    if(e.from!==undefined)rows.push(e);
    if(!n||e.mode==='return'||e.mode==='join'||seen.has(n.id))continue;
    seen.add(n.id);
    for(let i=n.edges.length-1;i>=0;i--){
      const edge=n.edges[i];
      if(edge.parallel){
        const last=i;
        while(i>0&&n.edges[i-1].parallel===edge.parallel)i--;
        stack.push({from:n.id,to:n.id,name:'parallel group',mode:'join',line:edge.line});
        for(let j=last;j>=i;j--){
          const branch=n.edges[j];
          if(branch.to!==undefined&&!oneWay(branch))stack.push({from:branch.to,to:n.id,name:branch.name,mode:'return',line:branch.line});
        }
        for(let j=last;j>=i;j--)stack.push({...n.edges[j],from:n.id});
      }else{
        if(edge.to!==undefined&&!oneWay(edge))stack.push({from:edge.to,to:n.id,name:edge.name,mode:'return',line:edge.line});
        stack.push({...edge,from:n.id});
      }
    }
  }
  return rows;
}

export function spans(doc){
  const rows=[];
  for(const r of doc.resourceSpans)for(const scope of r.scopeSpans)for(const span of scope.spans){
    const {name,spanId,parentSpanId,traceId,startTimeUnixNano,endTimeUnixNano}=span;
    const start=BigInt(startTimeUnixNano),end=BigInt(endTimeUnixNano);
    if(typeof name!=='string'||!spanId||!traceId||end<start)throw Error('Invalid span');
    rows.push({name,spanId,parentSpanId,traceId,start,end});
  }
  if(!rows.length)throw Error('Empty trace');
  return rows.sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:0);
}

export function mountSolution(container,graph,openRecord){
  const {nodes,interfaces,gaps}=graph;
  const incoming=nodes.map(()=>[]);
  for(const n of nodes)for(const edge of n.edges)if(nodes[edge.to])incoming[edge.to].push({from:n,edge});
  const score=n=>(n.route?1000:n.topic?800:0)+(incoming[n.id].length?0:50)+Math.min(100,n.edges.filter(e=>nodes[e.to]).length);
  const entries=nodes.filter(n=>!n.resource).sort((a,b)=>score(b)-score(a));
  let root=entries[0],focus=root,level=0,filter='',page=0,trace=[],traceId,hide=true;
  const expanded=new Set(['0']);
  const host=el('section','frame');
  container.replaceChildren(host);
  const title=n=>n.route||n.name;
  const pick=(n,next=level)=>{
    root=focus=n;level=next;page=0;expanded.clear();expanded.add('0');render();
    if(host.getBoundingClientRect().top<0)host.scrollIntoView({block:'start'});
  };
  function guideLinks(panel,n){
    const matches=graph.records?.filter(r=>r.paths.includes(n.path))||[];
    if(!matches.length)return;
    const links=el('div','toolbar',el('small','','Guide records citing this file'));
    for(const record of matches){
      const label=record.title;
      links.append(openRecord?button(label,()=>openRecord(record.id),'link'):el('strong','',label));
    }
    panel.append(links);
  }
  function evidence(n){
    const info=el('div','info',el('strong','',title(n)),badge(n),el('code','',source(n)));
    info.append(el('span','',n.products.join(' · ')));
    if(n.unresolved)info.append(el('span','',n.unresolved));
    if(n.rules?.length)info.append(el('span','','Rule mentions in file · '+n.rules.join(', ')));
    if(n.tests?.length)info.append(el('span','','Test references · '+n.tests.map(source).join(', ')));
    if(n.edges.some(e=>e.unresolved))info.append(el('span','',n.edges.filter(e=>e.unresolved).length+' unresolved calls'));
    guideLinks(info,n);
    return info;
  }
  function slice(body,items,size){
    page=Math.min(page,Math.max(0,Math.ceil(items.length/size)-1));
    if(items.length>size){
      const prev=button('← Previous',()=>{page--;render()}),next=button('Next →',()=>{page++;render()});
      prev.disabled=!page;next.disabled=(page+1)*size>=items.length;
      body.append(el('div','pager',prev,el('span','',page*size+1+'–'+Math.min(items.length,(page+1)*size)+' of '+items.length),next));
    }
    return items.slice(page*size,(page+1)*size);
  }
  function board(body,systems){
    const groups=new Map(),byId=new Map();
    function include(n){
      if(byId.has(n.id))return;
      const area=n.path.split('/')[0];
      const key=systems?JSON.stringify([n.products,n.resource?'':area,n.kind,n.resource?n.name:'']):n.id;
      if(!groups.has(key))groups.set(key,{area,members:[],links:new Map(),n});
      const g=groups.get(key);
      if(score(n)>score(g.n))g.n=n;
      g.members.push(n);byId.set(n.id,g);
    }
    const rows=systems?[]:messages(nodes,root).filter(e=>e.mode!=='return');
    if(systems)nodes.forEach(include);
    else{
      include(root);
      for(const e of rows)if(nodes[e.to])include(nodes[e.to]);
    }
    for(const g of groups.values())for(const n of g.members)for(const edge of n.edges){
      const dest=byId.get(edge.to);
      if(!dest||dest===g)continue;
      const prior=g.links.get(dest);
      if(prior)prior.count++;
      else g.links.set(dest,{edge,from:n,count:1});
    }
    const all=[...groups.values()];
    if(systems)all.sort((a,b)=>b.links.size-a.links.size||b.members.length-a.members.length);
    const selected=byId.get(root.id);
    const heading=systems?'Environment overview':words(title(root));
    const description=systems?'Explore '+all.length+' components across '+graph.products.join(', ')+'. Select a card to see its entry points.':
      'Follow '+all.length+' participants from '+root.owner+'. Choose a handoff to inspect the calls.';
    body.append(el('h3','',heading),el('p','sub',description));
    const items=slice(body,all,12);
    const map=el('div','board'),grid=el('div','grid');
    const label=g=>{
      if(g.n.kind==='Data store'&&g.n.name==='db')return 'Database';
      if(!systems)return g.n.name;
      if(g.members.length===1||g.n.resource)return g.n.owner;
      const base=words(g.area).replace(/^src$/,'Core').replace(/^web$/,'Web').replace(/^plugins$/,'Plugin');
      const suffix={API:'API',Application:'services',Worker:'jobs','Data access':'storage',Interface:'UI'}[g.n.kind]||'';
      const name=base.charAt(0).toUpperCase()+base.slice(1);
      if(/^services?$/i.test(name)&&g.n.kind==='Application')return 'Application services';
      return g.n.kind==='Application'&&/^(Tools|Distribution)$/.test(name)?name:name+' '+suffix;
    };
    const notes=el('div','notes');
    function inspect(g,update){
      focus=g.n;
      if(systems)root=g.n;
      for(const [item,c] of cards)c.setAttribute('aria-pressed',String(g===item));
      const related=[];
      for(const [target,{edge,from,count}] of g.links){
        const b=button(edgeLabel(edge)+' '+label(target)+(count>1?' × '+count:''),()=>pick(from,systems?1:2),'link');
        b.title=from.path+':'+edge.line;related.push(b);
      }
      notes.replaceChildren(el('div','kicker','Developer notes'),el('div','note-title',el('strong','',label(g)),button(systems?'View workflow →':'View sequence →',()=>pick(g.n,systems?1:2),'next')));
      if(related.length)notes.append(el('div','toolbar',...related.slice(0,8)));
      else notes.append(el('p','sub',g.n.unresolved||'No further resolved handoffs from this component.'));
      if(related.length>8)notes.append(el('details','',el('summary','',String(related.length-8)+' more connections'),...related.slice(8)));
      if(g.n.rules?.length)notes.append(el('p','sub','Rule mentions · '+g.n.rules.join(', ')));
      if(g.n.tests?.length)notes.append(el('p','sub','Test references · '+g.n.tests.map(source).join(', ')));
      const list=el('details','',el('summary','',g.members.length+' source location'+(g.members.length===1?'':'s')+' · '+source(g.n)));
      list.ontoggle=()=>{
        if(!list.open||list.childElementCount>1)return;
        for(const member of g.members)list.append(button(title(member)+' · '+source(member),()=>pick(member,systems?1:2),'link'));
      };
      notes.append(list);
      guideLinks(notes,g.n);
      if(update){draw();notes.scrollIntoView({block:'nearest'})}
    }
    const cards=new Map();
    for(const g of items){
      const n=g.n;
      const c=button(badge(n),()=>inspect(g,true),'card');
      c.dataset.kind=n.kind;
      const fileCount=new Set(g.members.map(m=>m.path)).size;
      const sub=systems&&g.members.length>1?g.members.length+' symbols · '+fileCount+(fileCount===1?' file':' files'):
        n.resource?n.products.join(' · '):n.owner===n.name?n.path.split('/').pop():n.owner;
      c.append(el('strong','',words(label(g))),el('small','',sub),el('span','corner','↗'));
      c.title=title(n)+' · '+source(n);cards.set(g,c);
    }
    // Favor immediate neighbors with actual edges. Never insert an edge
    // between consecutive cards merely because they are adjacent on screen.
    const draw=()=>{
      const cols=Math.min(items.length,grid.clientWidth>=930?4:grid.clientWidth>=650?3:grid.clientWidth>=410?2:1);
      const order=[...items];
      const neighbor=(a,b)=>a.links.get(b)||b.links.get(a);
      const cost=()=>{
        let total=0;
        order.forEach((g,i)=>order.forEach((other,j)=>{
          if(i>=j||!neighbor(g,other))return;
          const d=Math.abs(i%cols-j%cols)+Math.abs(Math.floor(i/cols)-Math.floor(j/cols));
          total+=d===1?10:1/d;
        }));
        return total;
      };
      let best=cost();
      for(let pass=0;pass<3;pass++)for(let i=systems?0:1;i<items.length;i++)for(let j=i+1;j<items.length;j++){
        [order[i],order[j]]=[order[j],order[i]];
        const value=cost();
        if(value>best)best=value;else [order[i],order[j]]=[order[j],order[i]];
      }
      grid.style.setProperty('--columns',String(cols));
      for(const [i,g] of order.entries()){
        const c=cards.get(g);c.style.gridColumn=String(i%cols+1);c.style.gridRow=String(Math.floor(i/cols)+1);
      }
      for(const link of grid.querySelectorAll('.sd-wire,.sd-connectors'))link.remove();
      const rect=grid.getBoundingClientRect();
      for(const [i,g] of order.entries())for(const vertical of [true,false]){
        if(!vertical&&i%cols===cols-1)continue;
        const other=order[i+(vertical?cols:1)];
        if(!other)continue;
        const fwd=g.links.get(other),back=other.links.get(g);
        if(!fwd&&!back)continue;
        const {from,edge}=fwd||back;
        const a=cards.get(g).getBoundingClientRect(),b=cards.get(other).getBoundingClientRect();
        const caption=fwd&&back?'Both ways':edge.mode==='delivery'?'Delivers':edge.mode==='publish'?'Queues':
          edge.parallel?'Parallel':/^(save|insert|write|commit)/i.test(edge.name)?'Writes':
          /^(query|read|load|find)/i.test(edge.name)?'Reads':modes[edge.mode];
        const link=button(el('span','',caption),()=>pick(from,systems?1:2),'wire');
        link.dataset.axis=vertical?'v':'h';
        link.dataset.direction=fwd&&back?'both':fwd?'forward':'back';
        if(oneWay(edge)||edge.conditional)link.dataset.async='true';
        link.title=from.path+':'+edge.line+' · '+edge.name;
        link.setAttribute('aria-label',label(g)+' '+caption+' '+label(other));
        Object.assign(link.style,vertical?{left:a.left-rect.left+a.width/2+'px',top:a.bottom-rect.top+'px',height:b.top-a.bottom+'px'}:
          {left:a.right-rect.left+'px',top:a.top-rect.top+a.height/2+'px',width:b.left-a.right+'px'});
        grid.append(link);
      }
      // Use the gutters for non-adjacent calls. Dense maps show the links
      // touching the selected card first. No path crosses a card's text.
      const ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg');
      svg.setAttribute('class','sd-connectors');svg.setAttribute('aria-hidden','true');
      const missing=[];
      for(const [i,g] of order.entries())for(const [dest,link] of g.links){
        const j=order.indexOf(dest);
        if(j<0||Math.abs(i%cols-j%cols)+Math.abs(Math.floor(i/cols)-Math.floor(j/cols))===1)continue;
        missing.push({g,dest,i,j,link});
      }
      const centers=g=>{
        const r=cards.get(g).getBoundingClientRect();
        return {x:r.left-rect.left+r.width/2,y:r.top-rect.top+r.height/2,w:r.width/2,h:r.height/2};
      };
      let lane=0;
      for(const {g,dest,i,j,link} of missing){
        if(missing.length>5&&cards.get(g).getAttribute('aria-pressed')!=='true'&&cards.get(dest).getAttribute('aria-pressed')!=='true')continue;
        const a=centers(g),b=centers(dest),dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y);
        const shift=(lane++%3-1)*5;
        let path;
        if(!dx){
          const side=i%cols===cols-1?1:-1;
          const x=a.x+side*(a.w+11+shift);
          path='M'+(a.x+side*a.w)+' '+(a.y+13)+' H'+x+' V'+(b.y-13)+' H'+(b.x+side*(b.w+2));
        }else if(!dy){
          const y=a.y-a.h-12+shift;
          path='M'+(a.x+18)+' '+(a.y-a.h)+' V'+y+' H'+(b.x-18)+' V'+(b.y-b.h-2);
        }else{
          const x=a.x+dx*(a.w+20+shift),y=b.y-dy*(b.h+15+shift);
          path='M'+(a.x+dx*a.w)+' '+(a.y+dy*19)+' H'+x+' V'+y+' H'+(b.x-dx*28)+' V'+(b.y-dy*(b.h+2));
        }
        const line=document.createElementNS(ns,'path');
        line.setAttribute('d',path);line.setAttribute('marker-end','url(#sd-tip)');
        if(oneWay(link.edge)||link.edge.conditional)line.setAttribute('stroke-dasharray','4 3');
        svg.append(line);
      }
      const tip=document.createElementNS(ns,'marker');
      for(const [name,value] of Object.entries({id:'sd-tip',markerWidth:'7',markerHeight:'7',refX:'6',refY:'3.5',orient:'auto'}))tip.setAttribute(name,value);
      const head=document.createElementNS(ns,'path');head.setAttribute('d','M1 1 L6 3.5 L1 6');
      tip.append(head);svg.prepend(tip);grid.append(svg);

    };
    grid.append(...cards.values());map.append(grid);body.append(map,notes);
    inspect(items.includes(selected)?selected:items[0],false);
    const observer=new ResizeObserver(draw);
    observer.observe(grid);dispose=()=>observer.disconnect();
    if(!systems){
      const gaps=rows.filter(e=>e.unresolved);
      if(gaps.length){
        const details=el('details','',el('summary','',gaps.length+' unresolved calls'));
        details.ontoggle=()=>{if(details.open&&details.childElementCount===1)for(const e of gaps)details.append(el('p','sub',e.name+' · '+e.unresolved+' · '+nodes[e.from].path+':'+e.line))};
        body.append(details);
      }
    }
  }
  function sequence(body){
    const all=messages(nodes,root),missing=all.filter(e=>e.unresolved).length;
    const list=hide?all.filter(e=>!e.unresolved):all;
    body.append(el('h3','',title(root)),el('p','sub','Source order · dashed returns are inferred. One-way handoffs have no return. Shared callees expand once.'));
    if(missing)body.append(button((hide?'Show ':'Hide ')+missing+' unresolved calls',()=>{hide=!hide;page=0;render()}));
    const rows=slice(body,list,24);
    if(!rows.length){body.append(evidence(root));return}
    const ids=[...new Set(rows.flatMap(e=>[e.from,e.to]))];
    const plot=el('div','sequence');
    plot.style.gridTemplateColumns='repeat('+ids.length+', 160px)';
    for(const id of ids){
      const n=nodes[id];
      plot.append(n?button(n.name,()=>pick(n,3),'participant'):el('span','participant','Unresolved'));
    }
    for(let j=0;j<ids.length;j++){
      const rail=el('div','rail');rail.style.gridColumn=String(j+1);rail.style.gridRow='2 / span '+rows.length;plot.append(rail);
    }
    rows.forEach((e,i)=>{
      const a=ids.indexOf(e.from),b=ids.indexOf(e.to);
      const m=button((a>b?'← ':'')+edgeLabel(e)+' '+e.name+(a<b?' →':a===b?' ↻':''),()=>pick(nodes[e.from],3),'message');
      m.title=nodes[e.mode==='return'?e.to:e.from].path+':'+e.line;
      m.dataset.mode=e.mode;m.style.gridRow=String(i+2);
      m.style.gridColumn=(Math.min(a,b)+1)+' / span '+(Math.abs(a-b)+1);
      if(a===b)m.style.marginInline='6px';
      plot.append(m);
    });
    body.append(el('div','scroll',plot));
  }
  function execution(body){
    body.append(el('h3','',title(root)));
    const controls=el('div','toolbar',button(hide?'Show unresolved':'Hide unresolved',()=>{hide=!hide;page=0;render()}),
      button('Expand one level',()=>{
        for(const key of visibleBranches)expanded.add(key);
        render();
      }),button('Collapse all',()=>{expanded.clear();page=0;render()}));
    const input=el('input','');input.type='file';input.accept='.json';input.setAttribute('aria-label','Open OTLP JSON trace');
    input.onchange=async()=>{
      try{
        if(input.files[0].size>16*1024*1024)throw Error();
        trace=spans(JSON.parse(await input.files[0].text()));traceId=trace[0].traceId;render();
      }catch{controls.append(el('span','','Choose OTLP JSON containing spans, up to 16 MiB.'))}
    };
    controls.append(el('label','','Local OTLP trace ',input));body.append(controls);
    if(trace.length){
      const select=el('select','');select.setAttribute('aria-label','Imported trace');
      for(const id of new Set(trace.map(s=>s.traceId)))select.append(new Option(id,id,false,id===traceId));
      select.onchange=()=>{traceId=select.value;render()};
      const rows=trace.filter(s=>s.traceId===traceId),start=rows[0].start;
      const duration=Number(rows.reduce((end,s)=>s.end>end?s.end:end,start)-start)||1;
      const box=el('div','timeline',el('div','toolbar','Imported timing',select,button('Close trace',()=>{trace=[];render()})));
      for(const span of rows){
        const bar=el('div','bar');
        bar.style.marginLeft=100*Number(span.start-start)/duration+'%';
        bar.style.width=100*Number(span.end-span.start)/duration+'%';
        bar.title=span.spanId+' · parent '+(span.parentSpanId||'root');
        box.append(el('div','duration',el('span','',span.name+' · '+(Number(span.end-span.start)/1e6).toFixed(2)+' ms'),el('div','',bar)));
      }
      body.append(box);
    }
    body.append(el('p','sub','Static call tree · expand individual branches. Parallel groups share a join. Select a name to inspect source references.'));
    const stack=[{n:root,key:'0',depth:0}],rows=[];
    while(stack.length){
      const row=stack.pop(),{n,key,depth}=row;rows.push(row);
      if(!n||row.loop||!expanded.has(key))continue;
      for(let i=n.edges.length-1;i>=0;i--){
        const e=n.edges[i],target=nodes[e.to];
        if(hide&&!target)continue;
        const parent=rows.length-1;
        let ancestor=parent;
        while(ancestor!==undefined&&rows[ancestor].n!==target)ancestor=rows[ancestor].parent;
        stack.push({n:target,key:key+'.'+i,depth:depth+1,e,loop:ancestor!==undefined,parent});
      }
    }
    const tree=el('div','tree'),visibleBranches=[];
    for(const {n,key,depth,e,loop} of slice(body,rows,150)){
      const row=el('div','call');
      if(e?.parallel)row.dataset.group='parallel';
      if(e&&(oneWay(e)||e.mode==='retry'))row.dataset.group='async';
      if(depth)row.append(el('span','branch','└─'));
      row.style.paddingInlineStart=Math.min(16,depth)*15+6+'px';
      if(!loop&&n?.edges.some(edge=>!hide||edge.to!==undefined)){
        visibleBranches.push(key);
        const toggle=button(expanded.has(key)?'−':'+',()=>{
          if(!expanded.delete(key))expanded.add(key);
          render();host.querySelector('[data-key="'+key+'"]')?.focus({preventScroll:true});
        });
        toggle.dataset.key=key;toggle.setAttribute('aria-label','Toggle '+n.name);toggle.setAttribute('aria-expanded',String(expanded.has(key)));row.append(toggle);
      }
      row.append(el('small','',depth+' · '+(e?edgeLabel(e):'Entry')+(loop?' · cycle':'')));
      if(n)row.append(button(n.name,()=>{focus=n;render()},'symbol'));
      else row.append(el('span','',e.name+' · '+e.unresolved));
      if(e)row.append(el('small','','L'+e.line));
      if(hide&&n?.edges.some(edge=>edge.unresolved))row.append(el('small','',n.edges.filter(edge=>edge.unresolved).length+' unresolved'));
      tree.append(row);
    }
    body.append(tree);
  }
  function directory(body){
    body.append(el('h3','','Interface directory'),el('p','sub','Literal routes and event subscriptions · select a handler to open its workflow.'));
    if(!interfaces.length)body.append(el('p','','No literal routes or subscriptions found.'));
    for(const item of slice(body,interfaces,60)){
      const b=button(el('strong','',item.route),()=>pick(nodes[item.target],1),'route');
      b.append(el('span','',nodes[item.target].name),el('code','',source(item)));body.append(b);
    }
  }
  let dispose=()=>{};
  function render(){
    dispose();
    const nav=el('aside','nav',el('strong','',graph.repo),el('small','',graph.products.join(' · ')));
    levels.forEach((name,i)=>{
      const b=button('0'+(i+1)+'  '+name,()=>{level=i;page=0;focus=root;render()},'tab');
      b.setAttribute('aria-pressed',String(i===level));nav.append(b);
    });
    const search=el('input','search');search.type='search';search.placeholder='Find a route or symbol';search.setAttribute('aria-label',search.placeholder);search.value=filter;
    const results=el('div','results');
    function find(){
      const matches=entries.filter(n=>(level!==0||filter||n.route||n.topic||!incoming[n.id].length)&&[n.name,n.owner,n.route,n.topic,n.path,...n.products].join(' ').toLowerCase().includes(filter.toLowerCase()));
      results.replaceChildren(el('small','',matches.length+(level===0&&!filter?' entry points':' symbols')));
      let cursor=0;
      function more(){
        for(const n of matches.slice(cursor,cursor+45)){
          const b=button(title(n),()=>pick(n,level===4||level===0?1:level),'item');
          b.append(el('small','',n.owner+' · L'+n.line));b.title=source(n);
          if(n===root)b.setAttribute('aria-current','true');
          results.append(b);
        }
        cursor+=45;
        if(cursor<matches.length)results.append(button('Show more',e=>{e.currentTarget.remove();more()}));
      }
      more();
    }
    const operations=(graph.records||[]).filter(r=>r.kind==='operation'||r.kind==='job');
    if(operations.length){
      const select=el('select','search');
      select.setAttribute('aria-label','Business workflow');
      select.append(new Option('Business workflows',''));
      for(const [i,r] of operations.entries())select.append(new Option(r.title,String(i)));
      select.onchange=()=>{
        if(!select.value)return;
        const row=operations[Number(select.value)];
        const entry=entries.find(n=>n.products.includes(row.product)&&row.paths.includes(n.path));
        if(entry)pick(entry,1);
      };
      nav.append(select);
    }
    search.oninput=()=>{filter=search.value;find()};find();nav.append(search,results);
    const body=el('div','body',el('div','heading',el('div','kicker','Solution diagrams  /  '+levels[level]),el('div','status','Static analysis · '+graph.files+' files')));
    if(root){
      if(level<2)board(body,level===0);
      else [sequence,execution,directory][level-2](body);
      if(level===2||level===3){
        body.append(el('h4','','Developer notes'),evidence(focus));
        const links=el('div','toolbar');
        if(level<3)links.append(button('Open '+levels[level+1].toLowerCase()+' →',()=>pick(focus,level+1)));
        if(focus!==root)links.append(button('Follow this call',()=>pick(focus,3)));
        body.append(links);
      }
    }else body.append(el('h3','','No application symbols found'));
    if(gaps.length){
      const details=el('details','',el('summary','',gaps.length+' discovery gaps'));
      details.ontoggle=()=>{if(details.open&&details.childElementCount===1)for(const g of gaps)details.append(el('p','sub',g.path+' · '+g.reason))};
      body.append(details);
    }
    host.replaceChildren(nav,body);
  }
  render();
  return ()=>dispose();
}
