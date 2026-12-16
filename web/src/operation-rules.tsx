import { useId, useRef, useState } from 'react';
import { ArrowUpRight, ChevronDown, Eye, Info } from 'lucide-react';
import type { Catalog, CatalogNode, RevisionEvent } from './api';
import { connections, recordId, sameRecord, singularKind } from './catalog-model';
import { Dialog, EvidenceList } from './components';
import { openRecord, type Navigate } from './routes';

const central = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Chicago',
  dateStyle: 'medium',
  timeStyle: 'short',
});

function Revision({ label, event }: {label: string; event?: RevisionEvent | null}) {
  const commit = event?.commit;
  const timestamp = commit?.committed_at ?? event?.reviewed_at;
  const date = timestamp && new Date(timestamp.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'));
  return (
    <div className="rule-revision">
      <strong>{label}</strong>
      {event && <span className="rule-revision-byline">
        {date && !Number.isNaN(date.getTime()) && (
          <time dateTime={date.toISOString()} title="Central time">{central.format(date)}</time>
        )}
        <span>{commit?.author ?? event.reviewer}</span>
      </span>}
      {commit ? (
        <a href={commit.url} target="_blank" rel="noreferrer" title={commit.sha}>
          <code>{commit.sha.slice(0, 8)}</code> <ArrowUpRight size={12} aria-hidden="true" />
        </a>
      ) : <span className="muted">{event ? 'Not committed' : 'History unavailable'}</span>}
    </div>
  );
}

function RuleHistory({ node }: {node: CatalogNode}) {
  return (
    <div className="rule-history">
      <Revision label="Created" event={node.history?.created} />
      <Revision label="Updated" event={node.history?.updated} />
    </div>
  );
}

function Description({ node }: {node: CatalogNode}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const characters = Array.from(node.summary);
  const short = characters.length > 150 ? characters.slice(0, 149).join('').trimEnd() + '…' : node.summary;
  return (
    <div className="rule-description">
      <span>{short}</span>
      <span className="rule-description-preview"
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
          }
        }}>
        <button ref={trigger} type="button" className="icon-button" aria-label={'Preview description for ' + node.title}
          aria-expanded={open} aria-controls={id} title="Preview full description" onClick={() => setOpen(value => !value)}>
          <Eye size={16} aria-hidden="true" />
        </button>
        <span id={id} role="tooltip" className="rule-tooltip" tabIndex={open ? 0 : -1} hidden={!open}>{node.summary}</span>
      </span>
    </div>
  );
}

interface SelectedRule {
  node: CatalogNode;
  group: string;
}

function Details({ selected, catalog, onClose, navigate }: {
  selected: SelectedRule; catalog: Catalog; onClose: () => void; navigate: Navigate;
}) {
  const { node, group } = selected;
  const related = connections(catalog, node);
  return (
    <Dialog title={node.title} close={onClose} busy={false}>
      <div className="dialog-body rule-dialog-content">
        <dl className="rule-dialog-facts">
          <div><dt>Rule ID</dt><dd><code>{node.key}</code></dd></div>
          <div><dt>Applies here to</dt><dd>{group}</dd></div>
          <div><dt>Reviewed version</dt><dd>{node.version} {node.current_inventory ? '· Current inventory' : '· Earlier inventory'}</dd></div>
          {node.domain && <div><dt>Domain</dt><dd>{node.domain}</dd></div>}
          {node.availability && <div><dt>Availability</dt><dd className="rule-availability">{node.availability}</dd></div>}
        </dl>
        <section><h3>Full description</h3><p className="rule-full-description">{node.summary}</p></section>
        {node.outcome && node.outcome !== node.summary && <section><h3>Outcome</h3><p>{node.outcome}</p></section>}
        <section><h3>History</h3><RuleHistory node={node} />
          {node.history?.updated?.reason && <><h4>Latest review note</h4><p>{node.history.updated.reason}</p></>}
        </section>
        <section><h3>Source evidence</h3>
          {node.evidence.length ? <EvidenceList evidence={node.evidence} /> : <p>No source evidence is recorded.</p>}
        </section>
        {related.length > 0 && <section><h3>Linked records</h3><ul className="rule-linked-list">
          {related.map(({edge, node: linked, outgoing}) => (
            <li key={edge.relation + ':' + recordId(linked) + ':' + outgoing}>
              <button type="button" className="text-button" onClick={() => {
                onClose();
                navigate(openRecord(linked));
              }}>{linked.title}</button>
              <small>{singularKind[linked.kind]} · {outgoing ? edge.label : edge.inverse_label}</small>
            </li>
          ))}
        </ul></section>}
      </div>
      <footer className="dialog-actions">
        <button type="button" className="button" onClick={onClose}>Done</button>
      </footer>
    </Dialog>
  );
}

function RuleTable({ group, rules, select }: {
  group: string; rules: CatalogNode[]; select: (rule: SelectedRule) => void;
}) {
  return (
    <table className="rule-table" aria-label={'Business rules for ' + group}>
      <thead><tr>
        <th scope="col">Business Rule</th>
        <th scope="col">Short Description</th>
        <th scope="col">History <small>Central time</small></th>
        <th scope="col">Details</th>
      </tr></thead>
      <tbody>
        {rules.map(node => (
          <tr key={recordId(node)}>
            <th scope="row"><span>{node.title}</span><code>{node.key}</code></th>
            <td><Description node={node} /></td>
            <td><RuleHistory node={node} /></td>
            <td><button type="button" className="icon-button rule-details-button"
              aria-label={'Details for ' + node.title} title="Rule details" onClick={() => select({node, group})}>
              <Info size={18} aria-hidden="true" />
            </button></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function governing(catalog: Catalog, node: CatalogNode): CatalogNode[] {
  return connections(catalog, node)
    .filter(item => item.outgoing && item.edge.relation === 'governed-by' && item.node.kind === 'business-rule')
    .map(item => item.node)
    .sort((first, second) => first.title.localeCompare(second.title));
}

export function OperationFeatures({ catalog, operation, navigate }: {
  catalog: Catalog; operation: CatalogNode; navigate: Navigate;
}) {
  const [selected, setSelected] = useState<SelectedRule>();
  const featureConnections = connections(catalog, operation).filter(item =>
    item.node.kind === 'feature' && (item.outgoing && item.edge.relation === 'has-feature'
      || !item.outgoing && item.edge.relation === 'supports'));
  const features = [...new Map(featureConnections.map(item => [recordId(item.node), item.node])).values()]
    .sort((first, second) => first.title.localeCompare(second.title));
  const groups = features.map(feature => ({ feature, rules: governing(catalog, feature) }));
  const operationRules = governing(catalog, operation)
    .filter(rule => !groups.some(group => group.rules.some(linked => sameRecord(linked, rule))));
  const firstWithRules = groups.findIndex(group => group.rules.length > 0);
  return (
    <section className="operation-features" aria-labelledby="operation-features-heading">
      <header><h2 id="operation-features-heading">Features and business rules</h2></header>
      {!features.length && <p className="muted">No features are mapped to this operation.</p>}
      <div className="operation-feature-groups">
        {groups.map(({feature, rules}, index) => (
          <details className="panel operation-feature" key={recordId(feature)} open={index === Math.max(0, firstWithRules)}>
            <summary>
              <ChevronDown className="feature-chevron" size={17} aria-hidden="true" />
              <strong>{feature.title}</strong>
              <span>{rules.length} {rules.length === 1 ? 'rule' : 'rules'}</span>
            </summary>
            <div className="operation-feature-summary">
              <p>{feature.summary}</p>
              <button type="button" className="text-button" onClick={() => navigate(openRecord(feature))}>
                Open feature <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </div>
            {rules.length
              ? <RuleTable group={feature.title} rules={rules} select={setSelected} />
              : <p className="operation-feature-empty muted">No business rules are mapped directly to this feature.</p>}
          </details>
        ))}
        {operationRules.length > 0 && (
          <details className="panel operation-feature" open>
            <summary>
              <ChevronDown className="feature-chevron" size={17} aria-hidden="true" />
              <strong>Operation-wide rules</strong>
              <span>{operationRules.length} {operationRules.length === 1 ? 'rule' : 'rules'}</span>
            </summary>
            <RuleTable group="Operation-wide rules" rules={operationRules} select={setSelected} />
          </details>
        )}
      </div>
      {selected && <Details selected={selected} catalog={catalog} onClose={() => setSelected(undefined)} navigate={navigate} />}
    </section>
  );
}
