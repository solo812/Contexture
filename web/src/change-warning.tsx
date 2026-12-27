import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, CircleCheck, CircleX, Circle, X } from 'lucide-react';
import { errorText, getJson } from './api';
import { Dialog, Failure } from './components';
import { Compare, enrol, mismatch, NewPasscode, OwnerToken, type Subject } from './protection';
import type { Navigate } from './routes';

interface Answer { accept: boolean; name: string; note: string; at: string }
interface ChangedRule {
  id: string; title: string; protected: boolean; text: string; was?: string | null; missing: string[]; files: string[]; used_by: string[]; about?: string; answer?: Answer;
}
interface Change {
  key: string; at: string; from: 'agent' | 'commit'; rules: ChangedRule[]; code: {path: string; before: string; after: string}[]; also?: {product: string; key: string}[];
}
/** One rule to decide, from any product in the change. */
interface Item { rule: ChangedRule; change: Change; endpoint: string; product: string; subject?: Subject; state: 'waiting' | 'accepted' | 'refused' }

const nameKey = 'contexture.reviewer';
const saved = () => { try { return localStorage.getItem(nameKey) ?? ''; } catch { return ''; } };
const line = (text: string) => text.replace(/\s+/g, ' ').trim();

function stateOf(rule: ChangedRule, subject?: Subject): Item['state'] {
  if (!rule.protected) return !rule.answer ? 'waiting' : rule.answer.accept ? 'accepted' : 'refused';
  const state = subject?.revisions[0]?.state;
  return state === 'approved' ? 'accepted' : state === 'denied' ? 'refused' : 'waiting';
}
const words = { accepted: 'Accepted', refused: 'Refused', waiting: 'Needs an answer' };
const icons = { accepted: CircleCheck, refused: CircleX, waiting: Circle };

/** Shown over everything else while a commit or an agent waits. Every rule is handled in one visit, like merge conflicts. */
export function ChangeWarning({ path, changeKey, navigate, reload }: {path: string; changeKey: string; navigate: Navigate; reload: () => void}) {
  const [items, setItems] = useState<Item[]>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [at, setAt] = useState(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState(saved);
  const [reviewer, setReviewer] = useState('');
  // The passcode stays in this form only, so one entry covers the whole sitting.
  const secrets = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const read = async (workspace: string, key: string): Promise<{change: Change; rows: Item[]}> => {
      const endpoint = workspace + '/context';
      const { changes } = await getJson<{changes: Change[]}>(endpoint + '/changes?key=' + encodeURIComponent(key), {signal});
      const change = changes[0];
      if (!change) throw new Error('This change is no longer waiting. Start the commit or the agent’s request again.');
      return { change, rows: await Promise.all(change.rules.map(async rule => {
        const subject = rule.protected ? await getJson<Subject>(endpoint + '/protection?id=' + encodeURIComponent(rule.id), {signal}) : undefined;
        return { rule, change, endpoint, subject, product: decodeURIComponent(workspace.split('/').pop()!), state: stateOf(rule, subject) };
      })) };
    };
    (async () => {
      const first = await read(path, changeKey);
      const rest = await Promise.all((first.change.also ?? []).map(({product, key}) => read(path.slice(0, path.lastIndexOf('/') + 1) + encodeURIComponent(product), key)));
      if (signal.aborted) return;
      const rows = [first, ...rest].flatMap(part => part.rows);
      setItems(rows); setError('');
      // Move on to the next open rule. Stay on an answered one only when nothing is left.
      setAt(now => [...rows.keys()].map(i => (now + i) % rows.length).find(i => rows[i]!.state === 'waiting') ?? now);
    })().catch(e => { if (!signal.aborted) setError(errorText(e)); });
    return () => controller.abort();
  }, [path, changeKey, attempt]);
  const stale = !!items?.some(item => item.state === 'waiting' && item.subject?.revisions[0]?.stale);
  // An approval can change the text a linked rule is judged by. That review is prepared again by itself.
  useEffect(() => {
    if (!stale) return;
    const timer = window.setTimeout(() => setAttempt(v => v + 1), 1500);
    return () => window.clearTimeout(timer);
  }, [stale, items]);
  useEffect(() => { setNote(''); setProblem(''); heading.current?.focus({preventScroll: true}); }, [at, !items]);

  const total = items?.length ?? 0, left = items?.filter(item => item.state === 'waiting').length ?? 0;
  const refused = items?.filter(item => item.state === 'refused').length ?? 0, done = total > 0 && !left;
  const item = items?.[at], rule = item?.rule, subject = item?.subject, latest = subject?.revisions[0];
  const agent = items?.[0]?.change.from === 'agent';
  // New wording affects linked rules, so it is decided before them.
  const first = items?.findIndex(other => other.state === 'waiting' && other.rule.protected && other.rule.was != null && other.product === item?.product) ?? -1;
  const blocked = !!rule?.protected && rule.was == null && first >= 0;
  const signer = items?.find(other => other.subject)?.subject, enrolled = !!signer?.approvers.length;
  const signing = items?.some(other => other.rule.protected && other.state === 'waiting');
  const close = () => { reload(); navigate({change: undefined}); };

  async function answer(accept: boolean) {
    if (!item || !rule) return;
    setBusy(true); setProblem('');
    try {
      if (rule.protected) {
        const form = secrets.current!;
        if (!form.reportValidity()) return;
        const input = new FormData(form), get = (key: string) => String(input.get(key) ?? '');
        if (!line(note)) return setProblem('Add a note. It is kept with your decision.');
        let who = reviewer || signer!.approvers[0] || '';
        if (!enrolled) {
          if (mismatch(get)) return setProblem(mismatch(get));
          await enrol(item.endpoint + '/protection', get, signer!.credential_required);
          who = get('name').trim(); setName(who);
        }
        await getJson(item.endpoint + '/protection/decide', {
          body: {id: rule.id, revision: latest!.revision, fingerprint: latest!.fingerprint, accept, reviewer: who, passcode: get('passcode'), note: note.trim()},
          receiptCredential: signer!.credential_required ? get('credential').trim() : undefined,
        });
      } else {
        if (!name.trim()) return setProblem('Enter your name. It is kept with your answer.');
        await getJson(item.endpoint + '/changes/answer', {body: {key: item.change.key, id: rule.id, accept, name: name.trim(), note: line(note)}});
        try { localStorage.setItem(nameKey, name.trim()); } catch { /* Private browsing keeps nothing. */ }
      }
      setNote('');
      setAttempt(v => v + 1);
    } catch (e) { setProblem(errorText(e)); setAttempt(v => v + 1); }
    finally { setBusy(false); }
  }
  const files = item && rule ? item.change.code.filter(file => rule.files.includes(file.path)) : [];
  const by = rule?.protected ? {name: latest?.reviewer, note: latest?.note} : rule?.answer;

  return <Dialog title="Sensitive change detected" busy={busy} close={close} className="cw">
    <div className="cw-band" role="alert" data-done={done && !refused || undefined}>
      {done && !refused ? <CircleCheck size={26} aria-hidden="true"/> : <AlertTriangle size={26} aria-hidden="true"/>}
      <div>{!done ? <><strong>{agent ? 'An agent is waiting for you.' : 'A commit is waiting for you.'}</strong>
          <p>{total === 1 ? 'This change affects a business rule. Check that it is right.' : 'This change affects ' + (total || 'several') + ' business rules. Go through them here. Work continues after the last one.'}</p></> :
        refused ? <><strong>{agent ? 'The agent has your answers.' : 'The commit is stopped.'}</strong>
          <p>You said no to {refused} of {total}. {agent ? 'It will not make those changes.' : 'Your files are unchanged. Correct them, then commit again.'}</p></> :
        <><strong>Everything is handled.</strong><p>{agent ? 'The agent' : 'Your commit'} continues by itself. You can close this page.</p></>}</div>
    </div>
    {error && <div className="dialog-body"><Failure message={error}/><button className="button" onClick={() => setAttempt(v => v + 1)}>Try again</button></div>}
    {!items && !error && <div className="dialog-body"><p role="status">Loading the changes…</p></div>}
    {items && item && rule && <div className="cw-sitting" data-single={total === 1 || undefined}>
      {total > 1 && <nav aria-label="Rules to check">
        <p role="status">{total - left} of {total} handled</p>
        <progress max={total} value={total - left} aria-hidden="true"/>
        <ol>{items.map((other, i) => {
          const Icon = icons[other.state];
          return <li key={other.product + other.rule.id}><button type="button" aria-current={i === at ? 'step' : undefined} data-state={other.state} disabled={busy} onClick={() => setAt(i)}>
            <Icon size={17} aria-hidden="true"/><span>{other.rule.title}<small>{words[other.state]}{other.rule.protected && ' · protected'}</small></span></button></li>;
        })}</ol>
      </nav>}
      <section className="cw-rule pr-page" aria-labelledby="cw-rule-title">
        <div className="pr-line"><h3 id="cw-rule-title" ref={heading} tabIndex={-1}>{rule.title}</h3>
          <span className="pr-state" data-state={item.state === 'accepted' ? 'approved' : item.state === 'refused' ? 'denied' : 'pending'}>
            {item.state !== 'waiting' ? words[item.state] : rule.protected ? 'Needs your approval' : 'Needs a check'}</span></div>
        <div><h4>{rule.was != null ? 'New wording of the rule' : 'The rule says'}</h4>
          {rule.was != null ? <Compare before={rule.was} after={rule.text}/> : <p className="cw-says">{rule.text}</p>}</div>
        {rule.about && <div><h4>Why</h4><p className="cw-about">{rule.about}</p></div>}
        {!!rule.missing.length && <p className="feedback warning">The rule says {rule.missing.map(word => '“' + word + '”').join(', ')}. The code no longer does.</p>}
        {files.map(file => <div key={file.path} className="cw-file">
          <code>{file.path}</code>
          <div className="cw-sides">
            <div data-side="before"><h4>Before</h4><pre tabIndex={0}>{file.before || 'Nothing'}</pre></div>
            <div data-side="after"><h4>Now</h4><pre tabIndex={0}>{file.after || 'Removed'}</pre></div>
          </div>
        </div>)}
        {agent && !files.length && <p className="cw-about">The code has not been changed yet.</p>}
        {!!rule.used_by.length && <details className="cw-used"><summary>What uses this code ({rule.used_by.length})</summary>
          <ul>{rule.used_by.map(row => <li key={row}>{row}</li>)}</ul>
          <small>Found by reading the code. A call that is only decided while the product runs may be missing.</small></details>}
        {item.state !== 'waiting' && <p className="cw-answered">{by?.name}{by?.note && ': ' + by.note}</p>}
        {item.state === 'waiting' && (blocked ? <p className="feedback warning">Decide on the new wording first. This rule depends on it.
          {' '}<button type="button" className="text-button" onClick={() => setAt(first)}>Go to {items[first]!.rule.title}</button></p> :
          latest?.stale ? <p role="status">Preparing the current version of this review…</p> : <>
            {!rule.protected && <label className="field">Your name<input value={name} required maxLength={120} autoComplete="name" onChange={e => setName(e.target.value)}/></label>}
            <label className="field">{rule.protected ? 'Decision note' : 'Note (optional)'}<textarea value={note} rows={2} maxLength={rule.protected ? 2000 : 600} onChange={e => setNote(e.target.value)}/></label>
          </>)}
        {/* The signature fields stay in place between rules, so the passcode is entered once. */}
        {signing && signer && <form ref={secrets} className="cw-sign" hidden={!rule.protected || item.state !== 'waiting' || blocked || latest?.stale} onSubmit={e => e.preventDefault()}>
          {enrolled ? <>
            <label className="field">Approver<select value={reviewer || signer.approvers[0]} onChange={e => setReviewer(e.target.value)}>{signer.approvers.map(who => <option key={who}>{who}</option>)}</select></label>
            <label className="field">Approval passcode<input key="passcode" type="password" name="passcode" required maxLength={200} autoComplete="off"/></label>
          </> : <>
            <p className="feedback warning">No one can approve yet. Choose a passcode only you know. It signs this decision and every later one.</p>
            <label className="field">Your name<input name="name" defaultValue={name} required maxLength={120} autoComplete="name"/></label>
            <NewPasscode/>
          </>}
          <OwnerToken required={signer.credential_required}/>
          <small>One entry covers every rule in this review. The passcode is never stored.</small>
        </form>}
        {problem && <Failure message={problem}/>}
        {item.state === 'waiting' && !blocked && !latest?.stale && <div className="pr-actions">
          <button type="button" className="button primary" disabled={busy} onClick={() => void answer(true)}><Check size={16}/>{busy ? 'Saving…' : rule.protected ? 'Approve change' : rule.was != null ? 'Use the new wording' : 'I checked this, the rule still holds'}</button>
          <button type="button" className="button pr-deny" disabled={busy} onClick={() => void answer(false)}><X size={16}/>{rule.protected ? 'Deny change' : rule.was != null ? 'Keep the old wording' : 'The change is wrong'}</button>
        </div>}
      </section>
    </div>}
    <footer className="dialog-actions">
      {total > 1 && <><button type="button" className="button" disabled={busy || at === 0} onClick={() => setAt(at - 1)}><ChevronLeft size={16}/>Previous</button>
        <button type="button" className="button" disabled={busy || at === total - 1} onClick={() => setAt(at + 1)}>Next<ChevronRight size={16}/></button></>}
      <button type="button" className="button" disabled={busy} onClick={close}>{done ? 'Close' : 'Decide later'}</button>
    </footer>
  </Dialog>;
}

/** What people answered about changes to ordinary rules. Approvals are listed with each protected rule. */
export function HandledChanges({ path }: {path: string}) {
  const [changes, setChanges] = useState<Change[]>();
  useEffect(() => {
    const controller = new AbortController();
    getJson<{changes: Change[]}>(path + '/context/changes', {signal: controller.signal}).then(result => setChanges(result.changes)).catch(() => undefined);
    return () => controller.abort();
  }, [path]);
  const seen = new Set<string>();
  const rows = (changes ?? []).flatMap(change => change.rules.flatMap(rule => {
    const id = rule.id + rule.answer?.at;
    if (!rule.answer || seen.has(id)) return [];
    seen.add(id);
    return [{id, rule, answer: rule.answer}];
  }));
  if (!rows.length) return null;
  return <section className="panel pr-list" aria-label="Checked changes">
    <h2>Checked changes <span>{rows.length}</span></h2>
    {rows.slice(0, 50).map(({id, rule, answer}) => <p key={id}><strong>{rule.title}</strong> · {answer.accept ? 'Accepted by ' : 'Refused by '}{answer.name}
      {' · '}{new Date(answer.at).toLocaleString()}{answer.note && <> · {answer.note}</>}</p>)}
  </section>;
}
