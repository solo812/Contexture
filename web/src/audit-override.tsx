import { useEffect, useState, type FormEvent } from 'react';
import { getJson, formatDate } from './api';

interface Override {
  sequence: number;
  enabled: boolean;
  credential_required: boolean;
  last?: { at: string; reason: string };
}

export function AuditOverride({ path, product }: { path: string; product: string }) {
  const endpoint = path + '/context/documentation-override';
  const [policy, setPolicy] = useState<Override>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getJson<Override>(endpoint, { signal: controller.signal })
      .then(value => { if (!controller.signal.aborted) setPolicy(value); })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load the documentation override. Check the service version and reload.'); });
    return () => controller.abort();
  }, [endpoint]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!policy || busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      setPolicy(await getJson<Override>(endpoint, {
        body: { enabled: !policy.enabled, sequence: policy.sequence, reason: form.get('reason') },
        receiptCredential: String(form.get('token') ?? '').trim() || undefined,
      }));
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the override. Reload to check its status.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel hb-block" aria-label="Documentation audit">
    <h2>Documentation audit</h2>
    {policy && <>
      <p role="status" className={policy.enabled ? 'feedback warning' : 'hb-note'}>
        <strong>Override {policy.enabled ? 'on' : 'off'} for {product} in this checkout. </strong>
        {policy.enabled ? 'Open findings stay visible. The audit allows work to proceed until you turn this off.'
          : 'The audit reports incomplete reviews and open findings as failures.'}
      </p>
      {policy.last && <p className="hb-note">Last changed {formatDate(policy.last.at)}{policy.last.reason && ' · ' + policy.last.reason}</p>}
      {editing ? <form className="hb-block" onSubmit={save}>
        <p>{policy.enabled ? 'Restore documentation checks for the next audit.' :
          'Use this for a hotfix. The override stays on until you turn it off. Rule approvals and deployment checks still apply.'}</p>
        <label className="field">Reason (optional)<input name="reason" maxLength={500} autoComplete="off" /></label>
        {policy.credential_required && <label className="field">Owner token<input name="token" type="password" autoComplete="off" required /></label>}
        <div className="actions">
          <button className="button primary" disabled={busy}>{policy.enabled ? 'Turn off override' : 'Turn on override'}</button>
          <button type="button" className="button" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancel</button>
        </div>
      </form> : <button type="button" className="button" onClick={() => setEditing(true)}>
        {policy.enabled ? 'Restore documentation checks' : 'Override documentation checks'}
      </button>}
    </>}
    {error && <p role="alert" className="feedback warning">{error}</p>}
  </section>;
}
