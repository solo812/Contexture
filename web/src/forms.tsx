import { useState, type FormEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { getJson, errorText, kindLabels, type Draft, type Kind, type Proposal } from './api';
import { Dialog, Failure } from './components';

export interface DraftSeed {
  kind: Kind;
  path?: string;
  record?: Draft;
}

interface ModalProps {

  endpoint: string;
  close: () => void;
  onSaved: (proposal: Proposal) => void;
}

interface EvidenceInput {
  path: string;
  anchor: string;
  line: string;
}

function evidenceInput(path = ''): EvidenceInput {
  return { path, anchor: '', line: '' };
}

export function NewDraft({ endpoint, inventory, close, onSaved, seed }: ModalProps & {
  inventory: number;
  seed: DraftSeed;
}) {
  const [format, setFormat] = useState<'fields' | 'json'>('fields');
  const [kind, setKind] = useState(seed.kind);
  const [title, setTitle] = useState(seed.record?.title ?? '');
  const [key, setKey] = useState(seed.record?.key ?? '');
  const [summary, setSummary] = useState(seed.record?.summary ?? '');
  const [evidence, setEvidence] = useState(() => seed.record?.evidence.length
    ? seed.record.evidence.map(item => ({ path: item.path, anchor: item.anchor ?? '', line: item.line ? String(item.line) : '' }))
    : [evidenceInput(seed.path)]);
  const [jsonText, setJsonText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function draftFromFields(): Draft {
    return {
      kind,
      key: key.trim(),
      title: title.trim(),
      summary: summary.trim(),
      evidence: evidence.map(({ path, line, anchor }) => ({
        path: path.trim(),
        anchor: anchor.trim() || null,
        line: line ? Number(line) : null,
      })),
    };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    let draft: unknown;
    if (format === 'json') {
      try {
        draft = JSON.parse(jsonText);
      } catch {
        setError('Enter valid draft JSON.');
        return;
      }
      if (!draft || typeof draft !== 'object' || Array.isArray(draft)) {
        setError('The draft must be a JSON object.');
        return;
      }
      if (seed.record && (!('kind' in draft) || draft.kind !== seed.record.kind || !('key' in draft) || draft.key !== seed.record.key)) {
        setError('Keep the record type and stable key when editing an existing record.');
        return;
      }
    } else {
      draft = draftFromFields();
    }
    setBusy(true);
    try {
      const proposal = await getJson<Proposal>(endpoint + '/proposals', {
        body: { inventory_id: inventory, draft },
      });
      onSaved(proposal);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  function editEvidence(index: number, field: keyof EvidenceInput, value: string) {
    setEvidence(evidence.map((entry, entryIndex) => entryIndex === index ? { ...entry, [field]: value } : entry));
  }

  return (
    <Dialog title={seed.record ? "Draft record change" : "New draft"} close={close} busy={busy}>
      <form onSubmit={submit} className="dialog-form">
        <div className="dialog-body">
          <p className="muted">Link the evidence you checked in inventory {inventory}.</p>
          <div className="view-switch" aria-label="Draft format">
            <button type="button" aria-pressed={format === 'fields'} onClick={() => setFormat('fields')}>Fields</button>
            <button type="button" aria-pressed={format === 'json'} onClick={() => {
              if (!jsonText) setJsonText(JSON.stringify(draftFromFields(), null, 2));
              setFormat('json');
            }}>Paste JSON</button>
          </div>
          {format === 'json' ? (
            <label className="field">Draft JSON<textarea required rows={13} spellCheck={false} className="json-editor" value={jsonText} onChange={e => setJsonText(e.target.value)} /></label>
          ) : (
            <>
              <div className="form-grid">
                <label className="field">Record type
                  <select value={kind} disabled={Boolean(seed.record)} onChange={e => setKind(e.target.value as Kind)}>
                    {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="field">Stable key
                  <input required value={key} readOnly={Boolean(seed.record)} onChange={e => setKey(e.target.value)} maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" placeholder="book-a-flight" />
                </label>
              </div>
              <label className="field">Title<input required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
              <label className="field">Summary<textarea required rows={4} maxLength={4000} value={summary} onChange={e => setSummary(e.target.value)} /></label>
              <div className="evidence-heading">
                <h3>Evidence</h3>
                <button className="button small" type="button" disabled={evidence.length === 8} onClick={() => setEvidence([...evidence, evidenceInput()])}><Plus size={16} />Add path</button>
              </div>
              {evidence.map((entry, index) => (
                <div className="evidence-fields" key={index}>
                  <div className="path-field">
                    <label className="field">Relative path<input required value={entry.path} onChange={e => editEvidence(index, 'path', e.target.value)} maxLength={400} placeholder="src/path/to/file" /></label>
                    {evidence.length > 1 && <button className="icon-button" type="button" aria-label={'Remove evidence ' + (index + 1)} onClick={() => setEvidence(evidence.filter((_, entryIndex) => entryIndex !== index))}><X size={18} /></button>}
                  </div>
                  <div className="form-grid locator-fields">
                    <label className="field">Anchor <span>(optional)</span><input value={entry.anchor} onChange={e => editEvidence(index, 'anchor', e.target.value)} maxLength={240} /></label>
                    <label className="field">Line <span>(optional)</span><input type="number" min="1" max="4294967295" value={entry.line} onChange={e => editEvidence(index, 'line', e.target.value)} /></label>
                  </div>
                </div>
              ))}
            </>
          )}
          {error && <Failure message={error} />}
        </div>
        <footer className="dialog-actions">
          <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit for review'}</button>
        </footer>
      </form>
    </Dialog>
  );
}

export function ReviewDraft({ endpoint, close, onSaved, proposal, decision }: ModalProps & {
  proposal: Proposal;
  decision: 'accept' | 'reject';
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const accept = decision === 'accept';

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const reviewed = await getJson<Proposal>(endpoint + '/proposals/' + proposal.id + '/review', {
        body: { decision, reason: reason.trim() },
      });
      onSaved(reviewed);
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={accept ? 'Accept draft' : 'Reject draft'} close={close} busy={busy}>
      <form className="dialog-form" onSubmit={submit}>
        <div className="dialog-body">
          <p className="review-title">{proposal.title}</p>
          {accept && <p className="muted">Confirm that the summary matches the linked evidence. Accepting this draft updates the reviewed record.</p>}
          <label className="field">Reason<textarea required value={reason} onChange={e => setReason(e.target.value)} rows={4} maxLength={500} /></label>
          {error && <Failure message={error} />}
        </div>
        <footer className="dialog-actions">
          <button type="button" className="button" onClick={close} disabled={busy}>Cancel</button>
          <button type="submit" className={'button ' + (accept ? 'primary' : 'danger')} disabled={busy || !reason.trim()}>
            {busy ? 'Saving…' : accept ? 'Accept draft' : 'Reject draft'}
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
