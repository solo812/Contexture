import { useEffect, useRef, useState } from 'react';
import { getJson } from './api';
import { format, linkFiles } from '../../plugins/contexture/skills/contexture-maintain/scripts/solution-files.mjs';
import { mountSolution } from '../../plugins/contexture/skills/contexture-maintain/scripts/solution-view.mjs';
import '../../plugins/contexture/skills/contexture-maintain/scripts/solution.css';

export function SolutionMap({path,openRecord}: {path: string; openRecord: (id: string) => void}) {
  const open = useRef(openRecord);
  open.current = openRecord;
  const container = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const abort = new AbortController();
    const host = container.current!;
    let cleanup: (() => void) | undefined;
    setMessage('Loading diagrams…');
    getJson<{ format: string }>(path + '/context/diagrams', { signal: abort.signal }).then(saved => {
      if (!abort.signal.aborted) {
        // A guide saved by an older release still holds a finished graph.
        cleanup = mountSolution(host, saved.format === format ? linkFiles(saved) : saved, id => open.current(id));
        setMessage('');
      }
    }).catch(() => {
      if (!abort.signal.aborted)
        setMessage('Diagrams unavailable. Check owner access and run agent.mjs diagrams in the checkout, then reload.');
    });
    return () => {abort.abort();cleanup?.();host.replaceChildren();};
  }, [path]);
  return <section aria-label="Solution diagrams">
    {message && <p role="status">{message}</p>}
    <div ref={container}/>
  </section>;
}
