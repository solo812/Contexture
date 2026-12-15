import { FileSearch, ListChecks, BookCopy, Plus, ChevronDown, TerminalSquare } from 'lucide-react';
import { formatDate, kindLabels, type Plan } from './api';
import { Empty, TypeIcon } from './components';
import type { DraftSeed } from './forms';

export function SetupInstructions() {
  return (
    <details className="setup">
      <summary><TerminalSquare size={17} aria-hidden="true" />Attach a local folder</summary>
      <p>Run these commands from the app folder with the local service running.</p>
      <pre>{'contexture attach --key my-app --product my-app --plan\ncontexture attach --key my-app --product my-app --apply'}</pre>
      <p>Reload the workspace list after applying.</p>
    </details>
  );
}

export function PlanView({ plan, draft }: {plan: Plan; draft: (seed: DraftSeed) => void}) {
  const { inventory, prompts } = plan;
  const acceptedTotal = prompts.reduce((sum, prompt) => sum + prompt.accepted_records, 0);
  const areasWithHints = prompts.filter(prompt => prompt.path_count > 0).length;

  return (
    <>
      <div className="metrics">
        <div className="metric"><span className="metric-icon"><FileSearch size={18} aria-hidden="true" /></span><div><strong>{inventory.files.toLocaleString()}</strong><span>Indexed files</span></div></div>
        <div className="metric"><span className="metric-icon"><ListChecks size={18} aria-hidden="true" /></span><div><strong>{areasWithHints}</strong><span>Areas with path hints</span></div></div>
        <div className="metric"><span className="metric-icon"><BookCopy size={18} aria-hidden="true" /></span><div><strong>{acceptedTotal}</strong><span>Current reviewed records</span></div></div>
      </div>
      <div className="plan-layout">
        <section className="panel prompt-panel" aria-labelledby="prompts-heading">
          <header className="panel-heading">
            <h2 id="prompts-heading">What to document</h2>
            <p>Start with a path hint, inspect it locally, and submit a draft with evidence.</p>
          </header>
          {prompts.length === 0 && <Empty title="No documentation prompts"><p>Refresh this folder from the host CLI.</p></Empty>}
          {prompts.map(prompt => (
            <details key={prompt.kind} className="prompt-item" open={prompt.kind === 'document'}>
              <summary>
                <TypeIcon kind={prompt.kind} />
                <span className="prompt-title">{kindLabels[prompt.kind]}</span>
                <span className="prompt-count">{prompt.path_count} {prompt.path_count === 1 ? 'path' : 'paths'}</span>
                <ChevronDown className="disclosure" size={17} aria-hidden="true" />
              </summary>
              <div className="prompt-body">
                <p>{prompt.guidance}</p>
                {prompt.sample_paths.length > 0 ? (
                  <ul aria-label={'Sample paths for ' + kindLabels[prompt.kind]} className="path-list">
                    {prompt.sample_paths.map(path => <li key={path}><code>{path}</code></li>)}
                  </ul>
                ) : <p className="path-empty">No paths matched this area. Add a draft if you find evidence in the indexed files.</p>}
                <button type="button" className="button small" onClick={() => draft({ kind: prompt.kind, path: prompt.sample_paths[0] })}>
                  <Plus size={15} /> Draft record
                </button>
              </div>
            </details>
          ))}
        </section>
        <aside className="plan-aside" aria-label="Local inventory">
          <section className="panel inventory-panel" aria-labelledby="inventory-heading">
            <header className="panel-heading"><h2 id="inventory-heading">Local inventory</h2></header>
            <dl className="inventory-meta">
              <div><dt>Repository</dt><dd><code>{inventory.scope.repo}</code></dd></div>
              <div><dt>Worktree</dt><dd><code>{inventory.scope.worktree}</code></dd></div>
              <div><dt>Inventory ID</dt><dd><code>#{inventory.inventory_id}</code></dd></div>
              <div><dt>Indexed</dt><dd>{formatDate(inventory.indexed_at)}</dd></div>
              <div><dt>Fingerprint</dt><dd className="fingerprint"><code>{inventory.fingerprint}</code></dd></div>
            </dl>
            <div className="inventory-note">Use <code>contexture refresh</code> in this folder to capture changed paths. Source contents stay on the host.</div>
          </section>
          <SetupInstructions />
        </aside>
      </div>
    </>
  );
}
