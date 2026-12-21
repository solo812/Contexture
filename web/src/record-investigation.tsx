import { Detail } from './atlas-detail';
import { useRead } from './atlas';
import { RefreshCw } from 'lucide-react';
import { Failure } from './components';
import { sectionOfKind } from './context-model';
import { useState } from 'react';
import { savePreferences, togglePin, usePreferences } from './preferences';
import { clearedSelection, type Navigate, type RecordPart, type Route } from './routes';

const tabOf = { implementation: 'implementation', verification: 'tests', related: 'related', history: 'history' } as const;
const partOf: Record<string, RecordPart | undefined> = {
  implementation: 'implementation', tests: 'verification', rules: 'related', work: 'related', docs: 'related', related: 'related', history: 'history',
};

/**
 * How a record is built, verified and connected, read live from the workspace and shown as one part of the record's
 * own page. Links inside it stay on record pages; tools open on their own pages in the same navigation.
 */
export default function RecordInvestigation({ path, id, part, route, navigate, owner, agent }: {
  path: string;
  id: string;
  part: Exclude<RecordPart, 'source'>;
  route: Route;
  navigate: Navigate;
  owner: boolean;
  agent: boolean;
}) {
  const { data, error, retry } = useRead({ path }, JSON.stringify({ id }));
  const preferences = usePreferences(path);
  const [notice, setNotice] = useState('');
  const pin = (target: string) => {
    if (!preferences) return;
    const next = togglePin(preferences, target);
    if (!next) return setNotice('Unpin a record before adding another.');
    setNotice('');
    void savePreferences(path, next).then(kept => { if (!kept) setNotice('Pins are kept in this tab only.'); });
  };
  const go: Navigate = (changes, replace) => {
    if (changes.view) return navigate(changes, replace);
    // A tool, a filtered list or every related record opens on its own page.
    if (changes.section) return navigate({ ...changes, view: 'atlas' }, replace);
    if (changes.id && changes.id !== id) {
      const section = sectionOfKind(changes.id.split(':')[0])?.id;
      return navigate(section ? { ...clearedSelection, view: 'guide', section, id: changes.id }
        : { ...clearedSelection, view: 'atlas', section: 'search', id: changes.id }, replace);
    }
    const { only, presentation: _presentation, ...rest } = changes;
    const next = only !== undefined ? { ...rest, part: partOf[only] ?? part } : rest;
    navigate(next, replace);
  };
  if (error) return <div className="hb-block"><Failure message={error} />
    <button className="button" onClick={retry}><RefreshCw size={16} aria-hidden="true" />Retry</button></div>;
  if (!data?.detail || !preferences) return <p role="status">Loading live workspace details…</p>;
  return <div className="hb-investigation atlas-content">
    {notice && <p className="ax-notice ax-saved" role="status">{notice}</p>}
    <Detail data={data} route={{ ...route, only: tabOf[part] }} navigate={go} pin={pin} owner={owner} retry={retry}
      pinned={preferences.pins.includes(id)} embedded={tabOf[part]} agent={agent} />
  </div>;
}
