import {SearchControls} from './search-controls';
import {accepts,sortResults,type SearchIndex,type Selection} from './search-fields';
import {useHandbookRanking,type RankedMatch,type SearchConnection} from './handbook-search';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AppWindow, BookOpen, Boxes, FileCode2, FlaskConical, GitFork, Scale, Search, SlidersHorizontal, X,
} from 'lucide-react';
import { kindLabels, type Evidence, type Kind } from './api';
import mark from './contexture-mark.svg';

const kindIcons = {
  document: BookOpen,
  'business-operation': GitFork,
  feature: Boxes,
  'business-rule': Scale,
  screen: AppWindow,
  endpoint: FileCode2,
  test: FlaskConical,
};

export function Brand() {
  return <a href="/" className="brand" aria-label="Contexture home"><img src={mark} alt="" width="32" height="32" />Contexture</a>;
}

export function TypeIcon({ kind }: {kind: Kind}) {
  const Icon = kindIcons[kind];
  return <span className={'type-icon type-' + kind}><Icon size={19} aria-hidden="true" /></span>;
}

export function KindLabel({ kind }: {kind: Kind}) {
  return <span className="type-label">{kindLabels[kind] ?? kind}</span>;
}

export function StatePill({ children, tone = 'neutral' }: {children: ReactNode; tone?: string}) {
  return <span className={'pill tone-' + tone}><span aria-hidden="true" />{children}</span>;
}

export function Failure({ message }: {message: string}) {
  return <div className="feedback failure" role="alert">{message}</div>;
}

export function Empty({ title, children }: {title: string; children: ReactNode}) {
  return <div className="empty"><h2>{title}</h2><div>{children}</div></div>;
}

export function EvidenceList({ evidence }: {evidence: Evidence[]}) {
  return (
    <ul className="evidence-list" aria-label="Evidence paths">
      {evidence.map((entry, index) => (
        <li key={index}>
          <FileCode2 size={15} aria-hidden="true" />
          <code>{entry.path}{entry.line ? ':' + entry.line : ''}</code>
          {entry.anchor && <span>{entry.anchor}</span>}
        </li>
      ))}
    </ul>
  );
}

export interface Suggestion {
  id: string;
  title: string;
  caption: string;
  icon: ReactNode;
}

/** Masthead search: Enter runs a full search, arrow keys pick one of the suggested records. */
export function QuickSearch({ disabled, suggest, pick, submit,connection,index }: {
  disabled?: boolean;
  connection?:SearchConnection;
  suggest: (query: string, ranked?:RankedMatch[]) => Suggestion[];
  pick: (id: string) => void;
  index?:SearchIndex;
  submit: (query: string,selection:Selection) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [advanced,setAdvanced]=useState(false);
  const [selection,setSelection]=useState<Selection>({criteria:{}});
  const [highlight, setHighlight] = useState(-1);
  const ranked=useHandbookRanking(connection,expanded && !disabled ? query : '',false,true);
  const active=Object.values(selection.criteria).filter(Boolean).length;
  const candidates=!disabled && expanded && !advanced && query.trim().length>1 ? suggest(query,active ? undefined : ranked) : [];
  const suggestions=(index ? sortResults(candidates.filter(s=>accepts(index.get(s.id),selection.criteria)),
    selection.sort,index,s=>s.id,s=>s.title) : candidates).slice(0,6);
  const selected = suggestions[highlight]?.id;
  useEffect(() => {
    if (selected) document.getElementById('quick-search-' + highlight)?.scrollIntoView({block:'nearest'});
    else if (highlight === -1) document.getElementById('quick-search-results')?.scrollTo(0,0);
  }, [selected, highlight, query]);
  useEffect(() => {
    if (disabled) return;
    function focus(event: globalThis.KeyboardEvent) {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      const editable = event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable]');
      if ((!editable && event.key === '/') || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener('keydown', focus);
    return () => document.removeEventListener('keydown', focus);
  }, [disabled]);

  function close() {
    setExpanded(false);
    setAdvanced(false);
    setHighlight(-1);
  }

  return (
    <form role="search" className="masthead-search"
      onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close();}}
      onKeyDown={event=>{if(event.key==='Escape'){close();input.current?.focus();}}}
      onSubmit={event => {
      event.preventDefault();
      if (disabled) return;
      if (highlight >= 0 && suggestions[highlight]) pick(suggestions[highlight].id);
      else submit(query,selection);
      close();
    }}>
      <Search size={16} aria-hidden="true" />
      <input type="search" role="combobox" aria-label="Search the workspace" placeholder="Search everything…" ref={input}
        aria-expanded={suggestions.length > 0} aria-autocomplete="list" aria-controls={suggestions.length ? 'quick-search-results' : undefined}
        aria-activedescendant={suggestions[highlight] ? 'quick-search-' + highlight : undefined}
        value={query} disabled={disabled} onChange={event => { setQuery(event.target.value); setHighlight(-1); setExpanded(true); }}
        onFocus={() => setExpanded(true)}
        onClick={() => setExpanded(true)}
        onKeyDown={event => {
          if (event.key === 'Escape') { close(); return; }
          if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && suggestions.length) {
            event.preventDefault();
            const next = event.key === 'ArrowDown' ? highlight + 1 : highlight < 0 ? suggestions.length - 1 : highlight - 1;
            setHighlight((next + suggestions.length) % suggestions.length);
          }
        }} />
      <kbd>/</kbd>
      {index && <button type="button" className="filter-toggle" aria-expanded={advanced} aria-label="Workspace search filters"
        onClick={()=>{setAdvanced(!advanced);setHighlight(-1)}}><SlidersHorizontal size={16}/>{active||null}</button>}
      {advanced && index && <div className="search-options">
        <strong>Search filters</strong>
        <SearchControls index={index} selection={selection} change={setSelection}/>
        <footer><button className="text-button" type="button" onClick={()=>setSelection({criteria:{}})}>Clear filters</button>
          <button className="button primary" type="submit">Show results</button></footer>
      </div>}
      {suggestions.length > 0 && <ul className="quick-search-results" id="quick-search-results" role="listbox" aria-label="Matching records">
        {suggestions.map((item, index) => <li key={item.id} id={'quick-search-' + index} role="option"
          aria-selected={highlight === index} onMouseDown={event => event.preventDefault()} onClick={() => { pick(item.id); close(); }}>
          {item.icon}<span><strong>{item.title}</strong><small>{item.caption}</small></span></li>)}
        <li role="option" aria-selected={false} onMouseDown={event=>event.preventDefault()} onClick={()=>{submit(query,selection);close();}}>See all results for “{query}”</li>
      </ul>}
    </form>
  );
}

export function Dialog({ title, close, busy, children, className }: {
  title: string;
  className?: string;
  close: () => void;
  busy: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={ref} className={className} onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }} aria-labelledby="dialog-title">
      <header className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon-button" type="button" aria-label="Close dialog" disabled={busy} onClick={close}><X size={20} /></button>
      </header>
      {children}
    </dialog>
  );
}

/** Shown when a page's code can no longer be fetched, usually because the portal was updated while it was open. */
export function StaleBuild() {
  return <div className="content" role="alert"><p>This part of Contexture was updated while the page was open.</p>
    <button className="button" onClick={() => location.reload()}>Reload to continue</button></div>;
}
