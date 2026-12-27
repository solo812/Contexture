import { useEffect, useMemo, useRef, useState } from 'react';
import { connections } from './navigation';
import { arc, pie, type PieArcDatum } from 'd3-shape';
import { ArrowLeft, ArrowUpRight, ChevronRight, CircleDot, Layers3, Network, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { Empty, Failure } from './components';
import { kindName, recordKind, sectionOfKind, type ContextIndex, type ContextRecord } from './context-model';
import { ownerText } from './guide-model';
import { clearedSelection, type Navigate, type Route } from './routes';
import { isProtected } from './protection';
import { SolutionMap } from './solution-map';
import './product-map.css';

const palette = ['var(--primary)', 'var(--violet)', '#cb6936', '#9760be', '#1775a4', '#9c7924', '#ce5576', '#588a43', '#526483', '#75717d'];
const limit = 220;
const ranks = ['operation', 'feature', 'business-rule', 'screen', 'job', 'gap'];
const rank = (record: ContextRecord) => ranks.includes(record.kind) ? ranks.indexOf(record.kind) : ranks.length;
const compare = (a: ContextRecord, b: ContextRecord) => rank(a) - rank(b) || a.title.localeCompare(b.title);
type Segment = { name: string; color: string; records: ContextRecord[] };

function areasFor(index: ContextIndex) {
  const areas = new Map<string, string>();
  for (const record of index.records) {
    const area = (record.fields['Business area'] || record.fields.Area || record.fields.Module)?.trim();
    if (area) areas.set(record.id, area);
  }
  // Use only direct, explicit classifications. A shared dependency must not appear to belong to one team.
  const resolved = new Map(areas);
  for (const record of index.records) {
    if (areas.has(record.id)) continue;
    const linked = new Set(index.neighbors(record).map(r => areas.get(r.id)).filter(Boolean));
    if (linked.size) resolved.set(record.id, linked.size === 1 ? [...linked][0]! : 'Shared across areas');
  }
  return resolved;
}

function groupRecords(records: ContextRecord[], areas: Map<string, string>, byType: boolean) {
  const grouped = new Map<string, ContextRecord[]>();
  for (const record of records) {
    const key = byType ? kindName(record.kind) : areas.get(record.id) || 'Unassigned';
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(record);
  }
  return [...grouped.entries()].sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b))
    .map(([name, rows], i) => ({ name, records: rows.sort(compare), color: palette[i % palette.length] }));
}

const xy = (angle: number, radius: number) => [Math.sin(angle) * radius, -Math.cos(angle) * radius];
const strip = arc<PieArcDatum<Segment>>().innerRadius(189).outerRadius(201).cornerRadius(3);
const polar = pie<Segment>().value(group => group.records.length).sort(null).padAngle(.035);
function plot(groups: Segment[], index: ContextIndex, focus?: ContextRecord) {
  // Every record remains searchable in the list even when the circumference is full.
  const count = groups.reduce((sum, group) => sum + group.records.length, 0);
  // Give small groups a place too. When there are more than 40 groups, retain the largest in the plot.
  const largest = groups.slice(0, 40);
  const total = largest.reduce((n,g) => n + g.records.length, 0);
  const visible = largest.map(group => ({ ...group, records: group.records.slice(0,
    count > limit ? 1 + Math.floor(group.records.length * (limit - largest.length) / total) : undefined) }));
  const segments = polar(visible);
  const dots = segments.flatMap(segment => {
    const { data, startAngle, endAngle, padAngle } = segment;
    const delta = (endAngle - startAngle - padAngle) / data.records.length;
    return data.records.map((record, i) => {
      const angle = startAngle + padAngle / 2 + (i + .5) * delta;
      const [x, y] = xy(angle, 175);
      const [cx, cy] = xy(angle, 83);
      const [rx, ry] = xy(angle, 189);
      return { record, x, y, cx, cy, rx, ry, color: data.color, radius: Math.min(6, Math.max(2, delta * 67)) };
    });
  });
  const positioned = new Map(dots.map(d => [d.record.id, d]));
  const edges = dots.flatMap(dot => {
    const { record, x, y, cx, cy, color } = dot;
    if (focus) return [{ from: record, to: focus, color, d: 'M' + [x,y] + 'L0,0' }];
    return index.neighbors(record).flatMap(other => {
      if (other.id <= record.id) return [];
      const end = positioned.get(other.id);
      if (!end) return [];
      return [{from: record, to: other, color, d: 'M' + [x,y] + 'C' + [cx,cy,end.cx,end.cy,end.x,end.y]}];
    });
  });
  // Distribute labels vertically so adjacent records near the top and bottom don't overlap.
  const labels = dots.length > 10 ? [] : [-1, 1].flatMap(side => {
    const items = dots.filter(({x}) => (x < 0 ? -1 : 1) === side).sort((a,b) => a.y - b.y);
    let last = -270;
    return items.map((dot, i) => {
      const y = Math.min(220 - (items.length-1-i)*48, Math.max(last+48, dot.y*1.24));
      last = y;
      const x = side * (Math.sqrt(Math.max(0, 209**2 - y**2)) + 8);
      return {x, y, side, dot};
    });
  });
  return { segments, dots, edges, labels };
}

function Diagram({ groups, index, focus, selectGroup, select }: {
  groups: Segment[]; index: ContextIndex; focus?: ContextRecord;
  selectGroup: (value: string) => void; select: (r: ContextRecord) => void;
}) {
  const { segments, dots, edges, labels } = useMemo(() => plot(groups, index, focus), [groups, index, focus]);
  const plotRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width >= 605));
    observer.observe(plotRef.current!);
    return () => observer.disconnect();
  }, []);
  const labeled = room && !!labels.length;
  const [hovered, hover] = useState<ContextRecord>();
  const [sector, highlight] = useState<Segment>();
  useEffect(() => { hover(undefined); highlight(undefined); }, [groups]);
  const active = hovered ? new Set([hovered.id]) : sector ? new Set(sector.records.map(r => r.id)) : undefined;
  const selected = (id: string) => !active || active.has(id);
  const count = groups.reduce((sum, group) => sum + group.records.length, 0);
  const text = hovered?.title || sector?.name;
  return <div className="map-plot" ref={plotRef}>
    <div className="map-key"><CircleDot size={14}/>{dots.length < count ? dots.length + ' of ' : ''}{count} {focus ? 'neighbors' : 'records'}
      <Network size={14}/>{edges.length} {edges.length === 1 ? 'link' : 'links'} shown</div>
    {/* Every graph interaction is also a named keyboard button in the adjoining list. */}
    <svg viewBox={labeled ? '-360 -252 720 504' : '-280 -247 560 494'} aria-hidden="true" onPointerLeave={() => { hover(undefined); highlight(undefined); }}>
      <circle r="220" className="map-perimeter"/>
      <circle r="153" className="map-orbit"/>
      <circle r="87" className="map-orbit"/>
      <g fill="none" className="map-lines">
        {edges.map(({ from, to, d, color }) => <path key={from.id + '|' + to.id} d={d} stroke={color}
          strokeOpacity={active ? selected(from.id) || selected(to.id) ? .93 : .024 : focus ? .55 : .34}
          strokeWidth={active && (selected(from.id) || selected(to.id)) ? 2.4 : edges.length > 450 ? .65 : labeled ? 1.9 : 1.25} />)}
      </g>
      {dots.map(({record, x, y, rx, ry, color, radius}) => <g key={record.id}
        onPointerEnter={() => hover(record)} onPointerLeave={() => hover(undefined)} onClick={() => select(record)}
        opacity={selected(record.id) || hovered && index.neighbors(hovered).includes(record) ? 1 : .32}>
        <line x1={x} x2={rx} y1={y} y2={ry} stroke={color} strokeOpacity=".45" />
        <circle cx={x} cy={y} r={hovered === record ? 8 : radius} fill={color} stroke="#fff" strokeWidth=".8"/>
        {isProtected(record) && <circle cx={x} cy={y} r={radius+2} fill="none" stroke={color} strokeWidth="1.4"/>}
        <circle cx={x} cy={y} r={Math.max(6, radius+3)} fill="transparent"/>
      </g>)}
      {segments.map(segment => {
        const { data, startAngle, endAngle } = segment;
        const angle = (startAngle + endAngle)/2;
        const [x,y] = xy(angle, 222);
        const [cx,cy] = xy(angle, 202);
        return <g key={data.name} className="map-arc" onClick={() => selectGroup(data.name)}
          onPointerEnter={() => highlight(data)} onPointerLeave={() => highlight(undefined)}>
          <path d={strip(segment) ?? ''} fill={data.color} opacity={sector && sector !== data ? .55 : 1}/>
          {!labeled && segments.length <= 12 && <>
            <line x1={x} x2={cx} y1={y} y2={cy} stroke={data.color}/>
            <circle cx={x} cy={y} r={11} fill="white" stroke={data.color} />
            <text x={x} y={y+4} fontSize="11" textAnchor="middle" fill="var(--ink)">{groups.findIndex(group => group.name === data.name)+1}</text>
          </>}
        </g>;
      })}
      {labeled && labels.map(({x,y,side,dot}) => <g key={dot.record.id}
        onClick={() => select(dot.record)} onPointerEnter={() => hover(dot.record)} onPointerLeave={() => hover(undefined)}>
        <line x1={x} y1={y} x2={dot.rx} y2={dot.ry} stroke={dot.color} strokeOpacity=".7" />
        <foreignObject x={x - (side===1 ? 0 : 137)} y={y-21} width={137} height={42}>
          <div className="map-callout" style={{borderColor:hovered === dot.record ? dot.color : undefined}}>
            <small style={{color:'var(--ink-2)'}}>{recordKind(dot.record)}</small>
            <span>{dot.record.title}</span>
          </div>
        </foreignObject>
      </g>)}
      {!labeled && hovered && <g pointerEvents="none">
        <foreignObject x={-122} y={-52} width={244} height={104}>
          <div className="map-tooltip">
            <small>{recordKind(hovered)} · {index.neighbors(hovered).length} linked</small>
            <strong>{hovered.title}</strong>
          </div>
        </foreignObject>
      </g>}
      {focus && (labeled || !hovered) && <g pointerEvents="none">
        <circle r="69" fill="#fff" stroke="#dbe5e8" strokeWidth="1.5" />
        <circle r="63" fill="#f2f8fa" />
        <foreignObject x={-56} y={-48} width={112} height={96}>
          <div className="map-hub"><small>{recordKind(focus)}</small><strong>{focus.title}</strong></div>
        </foreignObject>
      </g>}
    </svg>
    <p className="map-caption">{text ? <><strong>{text}</strong>{hovered && ' · ' + recordKind(hovered)}</> :
      focus ? 'Select a connected record to follow its links.' : 'Select a record for its connections or a band to browse the group.'}</p>
  </div>;
}

/** What the connection means from the focused record's side, in the same words as the record page. */
function relationText(index: ContextIndex, focus: ContextRecord, record: ContextRecord): string {
  const labels = [...new Set(connections(index, focus).filter(c => c.other.id === record.id).map(c => c.label))];
  return labels.length ? labels.join(' · ') : 'linked';
}

/** Starting points by question, so nobody has to know which list comes first. */
function EntryPoints({ index, navigate }: { index: ContextIndex; navigate: Navigate }) {
  const count = (kind: string) => index.byKind.get(kind)?.length ?? 0;
  const entries: [string, string, string, number | undefined][] = [
    ['operations', 'Find a task', 'What people do and the rules that govern it', count('operation')],
    ['screens', 'Start from a screen', 'What happens on each screen', count('screen')],
    ['glossary', 'Look up a word', 'Preferred terms and words to avoid', count('term')],
    ['coverage', 'What needs attention', 'Untested rules, wording and gaps', undefined],
  ];
  return <nav className="map-entries" aria-label="Start from">
    {entries.filter(([, , , n]) => n === undefined || n > 0).map(([section, title, about, n]) =>
      <button type="button" key={section} onClick={() => navigate({ ...clearedSelection, view: 'guide', section })}>
        <strong>{title}{n !== undefined && <span className="hb-count">{n}</span>}</strong><small>{about}</small></button>)}
  </nav>;
}

function Directory({ groups, focus, select, group, selectGroup, total, index }: {
  index: ContextIndex;
  groups: Segment[]; focus?: ContextRecord; select: (record: ContextRecord) => void;
  group?: string; selectGroup: (value: string) => void; total: number;
}) {
  const [search, setSearch] = useState('');
  const [take, setTake] = useState(50);
  const matching = search.toLowerCase().trim();
  const records = groups.flatMap(segment => segment.records.filter(record =>
    (!group || segment.name === group) && (!matching || (record.title + ' ' + record.id).toLowerCase().includes(matching)))
    .map(record => ({record, segment})));
  return <>
    <label className="map-find"><Search size={16}/><input value={search} type="search" aria-label="Find a record on the map"
      placeholder={focus ? 'Find a connection' : 'Find a record'} onChange={e => { setSearch(e.target.value); setTake(50); }}/></label>
    {focus && groups.length>1 && !group && <select className="map-filter" aria-label="Filter connections by group"
      value="" onChange={e => selectGroup(e.target.value)}><option value="">All groups</option>
      {groups.map(segment => <option key={segment.name}>{segment.name}</option>)}</select>}
    {group && <button className="map-back" onClick={() => selectGroup('')}><ArrowLeft size={14}/>{group}</button>}
    {!group && !focus && !matching ? <div className="map-groups">
      {groups.map(({ name, records, color }, i) => <button type="button" key={name} onClick={() => selectGroup(name)}>
        <span className="map-number" style={{color}}>{i + 1}</span><span>{name}
          <i><b style={{width: Math.max(3, records.length * 100 / total) + '%', background: color}} /></i>
        </span><strong>{records.length}</strong><ChevronRight size={14}/></button>)}
    </div> : <div className="map-results">
      {!records.length && <p>No matching records.</p>}
      {records.slice(0,take).map(({record,segment}) => <button key={record.id} onClick={() => select(record)}>
        <span style={{background:segment.color}}/><span>{record.title}
          <small>{recordKind(record)}{focus && ' · ' + relationText(index, focus, record)}</small></span>
        {isProtected(record) && <ShieldCheck size={16} aria-label="Protected"/>}<ChevronRight size={14}/></button>)}
      {records.length > take && <button className="text-button" onClick={() => setTake(take+50)}>Show more records</button>}
    </div>}
  </>;
}

export function ProductMap({ diagramPath, index, route, product, navigate, reload, open, loading, error }: {
  diagramPath?: string; index: ContextIndex; route: Route; product: string; navigate: Navigate; reload: () => void;
  open: (record: ContextRecord) => void; loading: boolean; error: string;
}) {
  const [revision,refreshDiagrams] = useState(0);
  const diagrams = diagramPath && route.presentation === 'diagrams';
  const guarded = route.only === 'protected';
  const areas = useMemo(() => areasFor(index), [index]);
  const focus = index.byId.get(route.id || '');
  const byType = route.presentation === 'type' || !areas.size;
  const colors = useMemo(() => new Map(groupRecords(index.records, areas, byType).map(group=>[group.name,group.color])),[index, areas, byType]);
  const groups = useMemo(() => {
    const pool = focus ? index.neighbors(focus) : index.records;
    return groupRecords(guarded ? pool.filter(isProtected) : pool, areas, byType)
      .map(group => ({ ...group, color:colors.get(group.name) || group.color }));
  }, [areas, byType, focus, index, guarded, colors]);
  const active = groups.find(group => group.name === route.domain);
  const visible = useMemo(() => active ? [active] : groups, [active, groups]);
  const total = groups.reduce((sum, group) => sum + group.records.length, 0);
  const selectGroup = (domain: string) => navigate({domain: active?.name === domain ? undefined : domain || undefined});
  const select = (record?: ContextRecord) => {
    navigate({ ...clearedSelection, section:'map', view:'guide', id:record?.id, presentation:route.presentation });
  };
  const guardedCount = (index.byKind.get('business-rule') || []).filter(isProtected).length;
  return <div className="content hb map-page">
    <header className="page-heading catalog-heading">
      <div><p className="catalog-crumb">{product}</p><h1>Product map</h1></div>
      <div className="page-actions">
        <div className="map-switch" role="group" aria-label="Group records by">
          {diagramPath && <button aria-pressed={!!diagrams} onClick={()=>navigate({presentation:diagrams?undefined:'diagrams'})}>Solution diagrams</button>}
          {areas.size > 0 && <button aria-pressed={!diagrams && !byType} onClick={() => navigate({presentation:undefined, domain:undefined})}><Layers3 size={14}/>Business area</button>}
          <button aria-pressed={!diagrams && byType} onClick={() => navigate({presentation:'type', domain:undefined})}><Network size={14}/>Record type</button>
        </div>
        <button className="icon-button" aria-label={diagrams?'Reload diagrams':'Reload map'} title={diagrams?'Reload diagrams':'Reload map'} disabled={loading} onClick={diagrams?()=>refreshDiagrams(v=>v+1):reload}><RefreshCw size={16}/></button>
      </div>
    </header>
    {error && <Failure message={error}/>}
    {diagrams ? <SolutionMap key={revision} path={diagramPath} openRecord={id=>{const record=index.byId.get(id);if(record)open(record)}}/> : <>
    {route.capture && <p className="feedback">Historical snapshot · {index.revision}</p>}
    {route.id && !focus && <p role="status" className="feedback warning">That record is unavailable in this workspace.</p>}
    {!focus && !!index.records.length && <EntryPoints index={index} navigate={navigate}/>}
    {!index.records.length ? <Empty title="No records yet"><p>Add a feature or business rule to start mapping this product.</p></Empty> :
      <section className="map-layout panel" aria-label="Record connections">
        <Diagram groups={visible} index={index} focus={focus} select={select} selectGroup={selectGroup}/>
        <aside className="map-browser" aria-label="Map directory">
          {focus ? <>
            <button className="map-back" onClick={() => select()}><ArrowLeft size={14}/>Whole product</button>
            <div className="map-selected"><small>{recordKind(focus)}{isProtected(focus) && ' · Protected'}</small>
              <h2>{focus.title}</h2><p>{ownerText(focus.summary)}</p>
              {sectionOfKind(focus.kind) && <button className="button primary small" onClick={() => open(focus)}>Open record <ArrowUpRight size={16}/></button>}
            </div>
            <h3>Connections <span>{total}</span></h3>
          </> : <>
            <h2>{byType ? 'Record types' : 'Business areas'}</h2>
            {!!guardedCount && <button className="map-protected" aria-pressed={guarded}
              onClick={() => navigate({ only:guarded ? undefined : 'protected', domain:undefined })}>
              <ShieldCheck size={17}/>{guardedCount} protected {guardedCount === 1 ? 'rule' : 'rules'}{guarded && <X size={14}/>}
            </button>}
          </>}
          <Directory index={index} key={JSON.stringify([focus?.id, active?.name, guarded, byType])} groups={groups} focus={focus} select={select}
            group={active?.name} selectGroup={selectGroup} total={total}/>
        </aside>
      </section>}
    {!!index.records.length && <p className="map-note">{!byType && 'Groups use the recorded area or the area of directly linked records. '}
      Each line joins two linked records. A double ring marks a protected rule. {(total > limit || visible.length > 40) && 'Large groups show a sample of dots. Search includes every record in view.'}</p>}
    </>}
  </div>;
}
