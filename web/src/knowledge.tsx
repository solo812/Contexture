import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDown, Check, FileCode2, X } from 'lucide-react';
import { errorText, formatDate, getJson, type Proposal, type ProposalState, type RecordEntry } from './api';
import { Empty, EvidenceList, Failure, KindLabel, StatePill, TypeIcon } from './components';

const PAGE_SIZE = 50;
type QueueFilter = ProposalState | 'all';
const statuses: QueueFilter[] = ['pending', 'accepted', 'rejected', 'all'];
const tones = { pending: 'warning', accepted: 'good', rejected: 'error' };

function KnowledgeList<T>({ path, getCursor, cursorName, identity, render, empty }: {
  path: string;

  getCursor: (row: T) => number;
  cursorName: 'before' | 'after';
  identity: string;
  render: (row: T) => ReactNode;
  empty: ReactNode;
}) {
  const [rows, setRows] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState<number>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const request = cursor === undefined ? path
      : path + (path.includes('?') ? '&' : '?') + cursorName + '=' + cursor;
    getJson<T[]>(request, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) {
        setRows(previous => cursor === undefined ? data : [...previous, ...data]);
        setMore(data.length === PAGE_SIZE);
      }
    }).catch(error => {
      if (!controller.signal.aborted) setError(errorText(error));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [cursor, cursorName, identity, path, retry]);

  return (
    <div className="knowledge-list" aria-busy={loading}>
      {rows.map(render)}
      {error && <><Failure message={error} /><button className="button" type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></>}
      {loading && <p className="feedback loading" role="status">Loading records…</p>}
      {!loading && !error && rows.length === 0 && empty}
      {!loading && !error && more && <button className="button load-more" type="button" onClick={() => setCursor(getCursor(rows[rows.length - 1]))}><ArrowDown size={16} />Load more</button>}
    </div>
  );
}

function EvidenceBlock({ evidence }: {evidence: Proposal['evidence']}) {
  return (
    <div className="evidence-block">
      <h3><FileCode2 size={16} aria-hidden="true" />Evidence</h3>
      <EvidenceList evidence={evidence} />
    </div>
  );
}

export function QueueView({ path, revision, currentInventory, owner, review }: {

  path: string;
  revision: number;
  currentInventory: number;
  owner: boolean;
  review: (proposal: Proposal, decision: 'accept' | 'reject') => void;
}) {
  const [filter, setFilter] = useState<QueueFilter>('pending');

  return (
    <>
      <div className="view-switch queue-filters" aria-label="Proposal status">
        {statuses.map(status => <button type="button" key={status} aria-pressed={filter === status} onClick={() => setFilter(status)}>{status}</button>)}
      </div>
      <KnowledgeList<Proposal>
        key={filter + revision}
        path={path + '/proposals?state=' + filter}

        cursorName="before"
        identity={filter}
        getCursor={proposal => proposal.id}
        empty={<Empty title={'No ' + (filter === 'all' ? '' : filter + ' ') + 'drafts'}><p>Drafts appear here when submitted for review.</p></Empty>}
        render={proposal => (
          <article className="panel knowledge-card" key={proposal.id}>
            <div className="knowledge-header">
              <TypeIcon kind={proposal.kind} />
              <div><KindLabel kind={proposal.kind} /><h2>{proposal.title}</h2></div>
              <StatePill tone={tones[proposal.state]}>{proposal.state}</StatePill>
            </div>
            <p className="knowledge-meta"><code>{proposal.record_key}</code><span>Draft #{proposal.id}</span><span>Inventory #{proposal.inventory_id}</span><span>{formatDate(proposal.created_at)}</span></p>
            <p className="knowledge-summary">{proposal.summary}</p>
            <EvidenceBlock evidence={proposal.evidence} />
            {proposal.review_reason && <div className="review-note"><strong>Review reason</strong><p>{proposal.review_reason}</p></div>}
            {proposal.state === 'pending' && proposal.inventory_id !== currentInventory && (
              <div className="feedback warning">This draft refers to an older inventory. Submit a fresh draft before accepting.</div>
            )}
            {proposal.state === 'pending' && owner && (
              <div className="card-actions">
                <button className="button small" type="button" onClick={() => review(proposal, 'reject')}><X size={16} />Reject</button>
                <button className="button small primary" type="button" disabled={proposal.inventory_id !== currentInventory} onClick={() => review(proposal, 'accept')}><Check size={16} />Accept</button>
              </div>
            )}
            {proposal.state === 'pending' && !owner && <p className="agent-note">Only the owner can review this draft.</p>}
          </article>
        )}
      />
    </>
  );
}

export function RecordsView({ path, revision }: {path: string; revision: number}) {
  return (
    <KnowledgeList<RecordEntry>
      key={revision}
      path={path + '/records'}

      cursorName="after"
      identity="records"
      getCursor={record => record.proposal_id}
      empty={<Empty title="No reviewed records"><p>Accept a draft in the review queue to add a record.</p></Empty>}
      render={record => (
        <article className="panel knowledge-card" key={record.proposal_id}>
          <div className="knowledge-header">
            <TypeIcon kind={record.kind} />
            <div><KindLabel kind={record.kind} /><h2>{record.title}</h2></div>
            <StatePill tone={record.current_inventory ? 'good' : 'warning'}>{record.current_inventory ? 'Current' : 'Older inventory'}</StatePill>
          </div>
          <p className="knowledge-meta"><code>{record.record_key}</code><span>Version {record.version}</span><span>Reviewed at inventory #{record.reviewed_inventory_id}</span></p>
          <p className="knowledge-summary">{record.summary}</p>
          <EvidenceBlock evidence={record.evidence} />
        </article>
      )}
    />
  );
}
