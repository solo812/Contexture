import { D } from './data.mjs';
import { useEffect, useState } from 'react';
import { Braces, Copy, Download, Maximize2, Minus, Plus } from 'lucide-react';
import { isFD } from './model.mjs';
import { useApp, Btn } from './main.jsx';

let serial = 0;
let ready = false;
function setup() {
  if (ready) return;
  window.mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: '-apple-system,BlinkMacSystemFont,Arial,sans-serif',
    themeVariables: {
      primaryColor: '#f0f4ff',
      primaryTextColor: '#263249',
      primaryBorderColor: '#9ab7df',
      lineColor: '#7993ae',
      signalColor: '#52677b',
      signalTextColor: '#243443',
      actorBkg: '#eef3ff',
      actorBorder: '#98b0dd',
      actorTextColor: '#173359',
      actorLineColor: '#b7c7d9',
      activationBkgColor: '#e8efff',
      activationBorderColor: '#285DCD',
      noteBkgColor: '#fff4dc',
      noteBorderColor: '#edc375',
      noteTextColor: '#604214',
      sequenceNumberColor: '#ffffff',
      labelBoxBkgColor: '#f3f5f8',
      labelTextColor: '#25324a',
    },
    sequence: {
      mirrorActors: false,
      width: 128,
      height: 43,
      actorMargin: 36,
      messageMargin: 28,
      useMaxWidth: false,
      wrap: true,
      wrapPadding: 6,
      diagramMarginX: 15,
      diagramMarginY: 12,
    },
  });
  ready = true;
}
export function sequence(f, alt = false, released = false) {
  const fd = isFD(f.id),
    path = fd ? null : (alt && f.alternate ? f.alternate.path : f.path).map((id) => D.nodes[id]);
  const [ui, endpoint, check, write, worker] = fd
    ? [f.control, f.endpoint, f.policy, 'Save and enqueue', f.job]
    : [path[0].title, path[1].symbol, path[2].symbol, path[3].title, path[4].title];
  const clean = (s) => s.replace(/[;#<>\n]/g, ' ').replace(/\s+/g, ' ');
  const event = fd ? f.event : path[4].symbol;
  const decision = fd
    ? f.id === 'F001'
      ? 'Time slot available'
      : 'Validated'
    : alt
      ? 'Manager review required'
      : 'Allowed';
  return [
    'sequenceDiagram',
    '    autonumber',
    '    participant UI as ' + clean(ui),
    '    participant API as ' + (fd ? 'Service API' : clean(path[1].title)),
    '    participant P as ' + (fd ? 'Policy' : clean(path[2].title)),
    '    participant DB as Store + outbox',
    '    participant J as Worker',
    '    UI->>+API: ' + clean(endpoint),
    '    API->>+P: ' + clean(check),
    '    P-->>-API: ' + decision,
    '    API->>+DB: ' + clean(write),
    '    DB-->>-API: Committed',
    '    API-->>-UI: ' + (alt ? '202 Pending approval' : 'Saved'),
    '    DB-->>+J: ' + clean(event),
    ...(fd && f.id === 'F001'
      ? [
          '    alt Primary site contact',
          '    J->>J: Send confirmation',
          '    else Missing site contact',
          released ? '    J->>J: Flag for follow-up' : '    J->>J: Use billing contact',
          released
            ? '    Note over DB,J: No email. CASE-003 and CASE-005 passed.'
            : '    Note over DB,J: CASE-003 failed. Expected follow-up only.',
          '    end',
        ]
      : ['    J->>J: ' + clean(worker)]),
    '    deactivate J',
  ].join('\n');
}
export function Sequence({ feature, alternate = false, expanded = false }) {
  const { open, copy, state } = useApp(),
    [markup, set] = useState(''),
    [error, report] = useState(''),
    [source, show] = useState(false),
    [zoom, scale] = useState(1);
  const released = state.cycle?.released && feature.id === 'F001';
  const text = sequence(feature, alternate, released);
  useEffect(() => {
    let active = true;
    set('');
    report('');
    async function render() {
      try {
        setup();
        const { svg } = await window.mermaid.render('sequence' + ++serial, text);
        if (active) set(svg);
      } catch {
        if (active) {
          report('Diagram unavailable. The Mermaid source is shown below.');
          show(true);
        }
      }
    }
    render();
    return () => {
      active = false;
    };
  }, [text]);
  function save() {
    const a = document.createElement('a');
    a.download = feature.id + '-calls.mmd';
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 800);
  }
  return (
    <div className="sequence">
      <div className="seqbar">
        <b>Mermaid</b>
        <small>
          Source sequence ·{' '}
          {released ? D.workflow.revision : isFD(feature.id) ? D.scale.revision : D.workspace.revision}
        </small>
        <span className="grow" />
        <Btn type="button" kind="ghost" icon={Braces} onClick={() => show(!source)}>
          {source ? 'Diagram' : 'Source'}
        </Btn>
        <Btn
          type="button"
          kind="ghost"
          icon={Copy}
          aria-label="Copy Mermaid"
          title="Copy Mermaid"
          onClick={() => copy(text)}
        />
        <Btn
          type="button"
          kind="ghost"
          icon={Download}
          aria-label="Download Mermaid"
          title="Download .mmd"
          onClick={save}
        />
        {!expanded && (
          <Btn
            type="button"
            kind="ghost"
            icon={Maximize2}
            aria-label="Expand sequence"
            onClick={() => open('sequence', feature.id, { alternate })}
          />
        )}
      </div>
      {error && <p>{error}</p>}
      {source ? (
        <pre>{text}</pre>
      ) : (
        <div className="seqcanvas" role="img" aria-label={feature.title + ' source sequence'}>
          {markup ? (
            <div
              style={{
                width: 100 * zoom + '%',
                minWidth: 610 * zoom,
                maxWidth: (feature.id === 'F001' ? 680 : 825) * zoom,
              }}
              dangerouslySetInnerHTML={{ __html: markup }}
            />
          ) : (
            <p>Drawing the call sequence…</p>
          )}
        </div>
      )}
      {!source && (
        <div className="seqbar">
          <small>Static analysis · Arrows show calls and returns.</small>
          <span className="grow" />
          <Btn
            type="button"
            kind="ghost"
            icon={Minus}
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() => scale(zoom - 0.25)}
          />
          <button type="button" onClick={() => scale(1)}>
            {100 * zoom}%
          </button>
          <Btn
            type="button"
            icon={Plus}
            kind="ghost"
            aria-label="Zoom in"
            disabled={zoom >= 2}
            onClick={() => scale(zoom + 0.25)}
          />
        </div>
      )}
    </div>
  );
}
