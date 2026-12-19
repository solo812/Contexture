import { useEffect, useState, useRef } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CodeXml,
  Copy,
  FileText,
  FlaskConical,
  GitBranch,
  GitPullRequest,
  History,
  Inbox,
  Layers3,
  LockKeyhole,
  Mail,
  MailCheck,
  Network,
  PackageCheck,
  PanelRightOpen,
  Play,
  RefreshCw,
  RotateCcw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  UserRoundCheck,
  Workflow,
  X,
} from 'lucide-react';
import { D } from './data.mjs';
import { Mark } from './art.jsx';
import { useApp, Btn, Badge, Source, download } from './main.jsx';
import { library } from './studio.jsx';
import { dateCT } from './model.mjs';
import {
  workerCode,
  initialCycle,
  transition,
  releaseChanges,
  suiteFor,
  patchFiles,
  buildOf,
  ready,
} from './cycle.mjs';
const w = D.workflow;
const trace = D.scale.investigations.F001;
const actor = w.people;
const who = (s) =>
  s
    .split(' ')
    .map((x) => x[0])
    .join('');
const linked = library.features.filter((f) => f.parts.includes(0)).length;
const record = (id) => library.byId.get(id);

function useCycle() {
  const app = useApp(),
    { save, state, go } = app;
  const c = state.cycle || initialCycle();
  function act(type, detail) {
    const next = transition(w, c, type, dateCT(), detail);
    if (next === c) return;
    if (type === 'ship') {
      next.changes = releaseChanges(w, next, library, state.edits);
      next.updates = Object.fromEntries(next.changes.map((e) => [e.after.id, e.after]));
    }
    save({ cycle: next });
    if (type === 'verify') return;
    if (type === 'report') go('case');
    else if (next.stage !== c.stage || ['generate', 'replay', 'refresh', 'expire'].includes(type)) {
      app.replace('case', {});
      window.scrollTo(0, 0);
    }
  }
  return { ...app, c, act };
}

function Restart({ compact = false }) {
  const { save, go } = useApp(),
    ref = useRef();
  return (
    <>
      <Btn
        kind="ghost"
        onClick={() => ref.current.showModal()}
        icon={RotateCcw}
        aria-label="Restart walkthrough"
      >
        {!compact && 'Restart'}
      </Btn>
      <dialog className="fdreset" ref={ref}>
        <h2>Restart this walkthrough?</h2>
        <p>
          Clear the simulated approvals, runs and release for {w.id}. Your own record edits and saved views stay
          in this browser.
        </p>
        <div className="actions">
          <Btn onClick={() => ref.current.close()}>Cancel</Btn>
          <Btn
            kind="primary"
            onClick={() => {
              ref.current.close();
              save({ cycle: null });
              go('visit', { place: 'delivery' });
            }}
          >
            Restart demo
          </Btn>
        </div>
      </dialog>
    </>
  );
}

function LocationMap() {
  return (
    <svg
      className="fdmap"
      viewBox="0 0 330 156"
      preserveAspectRatio="xMidYMid slice"
      aria-label="Illustrative map of the service site"
      role="img"
    >
      <defs>
        <pattern
          id="fdcity"
          width="84"
          height="62"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-19)"
        >
          <rect width="84" height="62" fill="#e7eae6" />
          <path d="M0 1H84M1 0V62M0 31H84M48 0V31M22 31V62" fill="none" stroke="#fff" strokeWidth="3" />
          <path d="M7 9h17v13H7zM28 9h12v8H28zM30 40h20v9H30zM60 37h17v16H60z" fill="#dbdfdb" />
        </pattern>
        <filter id="fdshadow">
          <feDropShadow dy="3" stdDeviation="3" floodOpacity=".25" />
        </filter>
      </defs>
      <rect width="330" height="156" fill="url(#fdcity)" />
      <path d="M0 6L42 0 75 76 0 100ZM225 132l37-19 32 43h-86Z" fill="#c9e6cd" />
      <path d="M200 -8Q220 26 259 43T331 130V-8Z" fill="#aed5ea" />
      <path
        d="M183 -9Q202 30 236 43C312 70 276 115 336 151M-10 132L288 26M60 -5L124 165M130 164L177 -12"
        stroke="#d5dfd8"
        strokeWidth="12"
        fill="none"
      />
      <path
        d="M183 -9Q202 30 236 43C312 70 276 115 336 151M-10 132L288 26M60 -5L124 165M130 164L177 -12"
        stroke="#fff"
        strokeWidth="8"
        fill="none"
      />
      <g fill="#657977" fontSize="8" fontWeight="500">
        <text transform="translate(17 118) rotate(-19)">Harbor Dr</text>
        <text transform="translate(213 127) rotate(-19)">Lake St</text>
      </g>
      <circle cx="173" cy="86" r="25" fill="var(--primary)" opacity=".13" />
      <path
        d="M173 87c-2-3-16-17-16-29a16 16 0 1132 0c0 12-14 26-16 29Z"
        fill="var(--primary)"
        filter="url(#fdshadow)"
        stroke="white"
        strokeWidth="2.5"
      />
      <circle cx="173" cy="58" r="5" fill="white" />
    </svg>
  );
}
function FDLogo() {
  return (
    <div className="fdlogo">
      <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" fill="var(--cyan)" rx="8" />
        <path fill="var(--navy)" d="M8 7h18l-3 5H8zm0 7h13l-3 5H8zm0 7h8l-3 5H8z" />
      </svg>
      FD Maintain
    </div>
  );
}
function Flag({ name, title, onPick, urgent }) {
  return (
    <button
      type="button"
      className={'fdflag' + (urgent ? ' alert' : '')}
      aria-label={'Inspect ' + title}
      title={'Inspect ' + title + ' · Alt Shift C'}
      onClick={() => onPick(name)}
    >
      {urgent ? <AlertTriangle /> : <Mark size={18} />}
    </button>
  );
}

export function Visit() {
  const { go, route, replace, open, copy: appCopy, c, act } = useCycle();
  const [point, pick] = useState(route.place || (route.try === 'yes' ? 'send' : 'delivery')),
    [tab, view] = useState(route.trace ? 'Call path' : 'Overview'),
    [newVisit, mode] = useState(route.try === 'yes'),
    [site, setSite] = useState('missing'),
    [notify, request] = useState(true),
    [result, setResult] = useState(false);
  const fixed = c.released;
  const warn = newVisit && notify && site === 'missing';
  const billing = warn && !fixed;
  function select(id) {
    pick(id);
    view('Overview');
    if (innerWidth <= 860 && id) window.scrollTo(0, 0);
  }
  function switchVisit(next) {
    setSite('missing');
    request(true);
    setResult(false);
    mode(next);
    select(next ? 'send' : 'delivery');
    replace('visit', { try: next ? 'yes' : '' });
  }
  useEffect(() => {
    const escape = (e) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) select('');
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);
  function target(name, title, urgent = false) {
    return {
      className: 'fdtarget ' + (point === name ? 'chosen' : '') + (urgent ? ' caution' : ''),
      tabIndex: 0,
      onKeyDown: (e) => {
        if (
          (e.altKey && e.shiftKey && e.key.toLowerCase() === 'c') ||
          (e.key === 'Enter' && e.target === e.currentTarget)
        ) {
          e.preventDefault();
          select(name);
        }
      },
      'aria-label': title,
    };
  }
  const icon = (id, title, urgent = false) => <Flag name={id} title={title} urgent={urgent} onPick={select} />;
  const after = !!fixed && newVisit;
  const complete = after && warn && result;
  const type =
    point === 'site'
      ? 'Site contact'
      : point === 'appointment'
        ? 'Appointment'
        : newVisit
          ? 'Send confirmation'
          : 'Visit confirmation';
  const story = point === 'delivery' || point === 'send';
  const safe = fixed ? w.supportAfter : w.support;
  return (
    <div className={'fdhost ' + (point ? 'hasblade' : '')}>
      <header className="fdmast">
        <FDLogo />
        <span className="fdmod">
          <CalendarDays />
          Dispatch
        </span>
        <span className="grow" />
        <span className="fdmode">Interactive demo</span>
        <button onClick={() => go('fd')}>
          <Mark size={18} />
          Contexture <ArrowUpRight />
        </button>
        <span className="fdperson" title={actor.reporter + ' · Dispatcher'}>
          {who(actor.reporter)}
        </span>
      </header>
      <div className="fdlayout">
        <main className="fdcontent">
          <div className="fdsub">
            <div className="fdcrumb">
              Service visits
              <ChevronRight />
              {newVisit ? 'New visit' : w.visit}
            </div>
            <button className="fdinspect" onClick={() => select(point ? '' : newVisit ? 'send' : 'delivery')}>
              <PanelRightOpen />
              {point ? 'Hide blade' : 'Inspect visit'}
            </button>
          </div>
          <div className="fdtitle">
            <div>
              <h1>{newVisit ? 'Schedule a service visit' : w.service}</h1>
              <p>
                {w.company} · {newVisit ? 'Follow-up visit' : 'Service visit ' + w.visit}
              </p>
            </div>
            {(!newVisit || result) && (
              <span className="fdscheduled">
                <CircleCheck />
                Scheduled
              </span>
            )}
          </div>
          <section className="fdpaper">
            <div className="fdsite">
              <div>
                <span className="fdlabel">
                  <Building2 />
                  Service location
                </span>
                <h2>{w.site}</h2>
                <p>{w.address}</p>
              </div>
              <LocationMap />
            </div>
            <div className="fddetails">
              <div {...target('appointment', 'appointment')}>
                <span className="fdlabel">
                  <CalendarDays />
                  Appointment
                </span>
                <b>{newVisit ? 'Thu, Dec 17' : w.when}</b>
                <small>{w.time} CT</small>
                {icon('appointment', 'appointment')}
              </div>
              <div>
                <span className="fdlabel">
                  <UserRound />
                  Technician
                </span>
                <b>{w.tech}</b>
                <small>Field service</small>
              </div>
              <div {...target('site', 'site contact')}>
                <span className="fdlabel">
                  <Mail />
                  Site contact
                </span>
                {newVisit && !result ? (
                  <select
                    aria-label="Site contact"
                    value={site}
                    onChange={(e) => {
                      setSite(e.target.value);
                      select('send');
                    }}
                  >
                    <option value="missing">No contact</option>
                    <option value="named">Robin Blake</option>
                  </select>
                ) : (
                  <b className={site === 'missing' ? 'fdbrown' : ''}>
                    {site === 'missing' ? 'Not assigned' : 'Robin Blake'}
                  </b>
                )}
                <small>{site === 'missing' ? 'Billing contact on file' : 'Primary contact'}</small>
                {icon('site', 'site contact')}
              </div>
            </div>
          </section>
          {!newVisit ? (
            <section className="fdpaper fdactivity">
              <div className="fdsection">
                <h2>Visit activity</h2>
                <small>Dec 11 · Central time</small>
              </div>
              <div className="fdtimeline">
                <div {...target('delivery', 'visit confirmation')} onClick={() => select('delivery')}>
                  <span className="fdti">
                    <MailCheck />
                  </span>
                  <div className="fdttext">
                    <div>
                      <b>Visit confirmation sent</b>
                      <small>9:14 AM</small>
                    </div>
                    <p>
                      Delivered to <strong>Billing contact</strong>
                    </p>
                    <span className="fdissue">
                      <AlertTriangle />
                      Site contact missing
                    </span>
                  </div>
                  {icon('delivery', 'visit confirmation')}
                </div>
                <div>
                  <span className="fdti">
                    <CalendarDays />
                  </span>
                  <div className="fdttext">
                    <div>
                      <b>Visit scheduled</b>
                      <small>9:14 AM</small>
                    </div>
                    <p>
                      {actor.reporter} assigned {w.tech}.
                    </p>
                  </div>
                </div>
                <div>
                  <span className="fdti">
                    <FileText />
                  </span>
                  <div className="fdttext">
                    <div>
                      <b>Service request created</b>
                      <small>9:08 AM</small>
                    </div>
                    <p>{w.company} · Annual maintenance</p>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="fdpaper fdnew">
              <h2>Confirmation</h2>
              <div {...target('send', 'send confirmation', billing)}>
                <label>
                  <input
                    type="checkbox"
                    checked={notify}
                    disabled={result}
                    onChange={(e) => {
                      request(e.target.checked);
                      select('send');
                    }}
                  />
                  Send confirmation to the primary site contact
                </label>
                {icon('send', 'send confirmation', billing)}
                <p>
                  {!notify
                    ? 'No email requested.'
                    : site === 'named'
                      ? result
                        ? 'Confirmation queued for Robin Blake.'
                        : 'Robin Blake will receive this confirmation.'
                      : fixed
                        ? result
                          ? 'Add a site contact to send a confirmation.'
                          : 'The visit can be saved. Add a site contact to send a confirmation.'
                        : 'A site contact has not been assigned.'}
                </p>
              </div>
              {result ? (
                <div className={'fdsaved ' + (billing ? 'bad' : '')} role="status">
                  <b>
                    {billing
                      ? 'Visit saved · Email sent to billing'
                      : 'Visit saved · ' + (!notify || warn ? 'No email queued' : 'One email queued')}
                  </b>
                  <p>
                    {complete
                      ? 'Missing site contact. Follow up before sending a confirmation.'
                      : billing
                        ? 'The old worker substituted the billing address. This is a simulated delivery.'
                        : 'Activity updated in this demo.'}
                  </p>
                </div>
              ) : null}
              <div className="fdend">
                {result ? (
                  <button className="fdsubmit" onClick={() => switchVisit(true)}>
                    Try another visit
                  </button>
                ) : (
                  <button
                    className="fdsubmit"
                    onClick={() => {
                      setResult(true);
                      select('send');
                      if (after && warn) act('verify');
                    }}
                  >
                    Save visit <ArrowRight />
                  </button>
                )}
              </div>
            </section>
          )}
          <div className="fdsub fdafter">
            <button onClick={() => switchVisit(!newVisit)}>
              {newVisit ? <ChevronLeft /> : <CalendarDays />}
              {newVisit ? 'Original visit' : 'Try a new visit'}
              {!newVisit && <ArrowRight />}
            </button>
            <small>Fictional data · No email leaves this demo</small>
          </div>
        </main>
        {point && (
          <aside className="fdblade" aria-label="Contexture blade">
            <div className="fdbhead">
              <Mark size={25} />
              <b>Contexture</b>
              <span className="grow" />
              <span className="fdrev">{after ? w.revision : w.baseline}</span>
              <Btn kind="ghost" icon={X} aria-label="Close blade" onClick={() => select('')} />
            </div>
            <div className="fdbtitle">
              <small>
                FD Maintain <ChevronRight /> {newVisit ? 'Schedule a visit' : 'Visit activity'}
              </small>
              <h2>{type}</h2>
            </div>
            <div className="fdbtabs">
              {['Overview', 'Call path', 'Support reply'].map((t) => (
                <button key={t} aria-pressed={t === tab} onClick={() => view(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="fdbbody" key={point + tab + newVisit + result}>
              {tab === 'Overview' ? (
                <>
                  {story ? (
                    <div className={'fdverdict ' + (after || (newVisit && !billing) ? 'ok' : '')}>
                      {after || (newVisit && !billing) ? <CircleCheck /> : <AlertTriangle />}
                      <div>
                        <b>
                          {complete
                            ? 'Fix confirmed in FD Maintain'
                            : after
                              ? 'Routing fix released'
                              : billing
                                ? result
                                  ? 'Wrong recipient detected'
                                  : 'This would email billing'
                                : newVisit
                                  ? result
                                    ? 'Saved as expected'
                                    : 'Ready to save'
                                  : 'Wrong recipient detected'}
                        </b>
                        <p>
                          {!newVisit
                            ? 'The worker used the billing address when it couldn’t find a site contact.'
                            : billing && result
                              ? 'The current build sent the confirmation to billing. The owner’s rule forbids this.'
                              : billing
                                ? 'The current worker falls back to a billing address. The approved rule forbids this.'
                                : warn
                                  ? 'The appointment stays scheduled. The worker stops and flags the missing contact.'
                                  : notify
                                    ? 'This visit has a primary site contact.'
                                    : 'The worker will skip the confirmation.'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p>
                      {point === 'site'
                        ? 'The primary contact belongs to this location. A billing address is only for financial correspondence.'
                        : 'The service reserves a slot before the email worker runs. Dispatch can continue if delivery fails.'}
                    </p>
                  )}
                  {fixed && !newVisit && (
                    <div className="fdmessage">
                      This original event is preserved. A later build fixed the routing issue.
                    </div>
                  )}
                  <div className="fdproof">
                    <button onClick={() => open('entry', point === 'appointment' ? 'SV-005' : w.rule)}>
                      <Scale />
                      <div>
                        <small>Approved rule · {point === 'appointment' ? 'SV-005' : w.rule}</small>
                        <b>
                          {point === 'appointment'
                            ? 'Prevent double booking'
                            : 'Save the visit and flag the missing contact. Never email billing.'}
                        </b>
                      </div>
                      <ChevronRight />
                    </button>
                    <button onClick={() => view('Call path')}>
                      <CodeXml />
                      <div>
                        <small>
                          {newVisit ? (result ? 'Replayed behavior' : 'Preflight') : 'Recorded behavior'} ·
                          Worker line 54
                        </small>
                        <b>
                          {newVisit && !warn
                            ? notify
                              ? 'Use the selected site contact'
                              : 'Skip confirmation'
                            : after
                              ? 'Missing recipient stops delivery'
                              : 'Billing contact used as fallback'}
                        </b>
                      </div>
                      <ChevronRight />
                    </button>
                    <button
                      onClick={() =>
                        after
                          ? open('entry', 'CASE-005')
                          : fixed
                            ? go('case', { step: 3 })
                            : open('entry', w.test)
                      }
                    >
                      <FlaskConical />
                      <div>
                        <small>
                          {after ? 'Verified' : 'Failed'} · Run {after ? w.finalRun : w.run}
                        </small>
                        <b>
                          {after ? 'No email and a visible warning' : 'One email queued. Warning untested.'}
                        </b>
                      </div>
                      <ChevronRight />
                    </button>
                  </div>
                  {!story && (
                    <button className="textlink" onClick={() => select(newVisit ? 'send' : 'delivery')}>
                      Inspect confirmation <ArrowRight />
                    </button>
                  )}
                  {complete && (
                    <button className="textlink" onClick={() => view('Support reply')}>
                      Review the follow-up reply <ArrowRight />
                    </button>
                  )}
                </>
              ) : tab === 'Call path' ? (
                <>
                  <p>
                    {newVisit && !warn
                      ? 'Reference trace for the missing-contact scenario.'
                      : after
                        ? 'Verified path for a missing site contact.'
                        : 'The recipient was selected inside the background job.'}
                  </p>
                  <ol className="fdtrail">
                    {w.stepsTrace.map(([time, name, source], i) => (
                      <li key={time + i} className={i === 3 && !after ? 'hot' : ''}>
                        <b>
                          {after && i >= 3 ? (i === 3 ? 'Site contact missing' : 'Warning recorded') : name}
                        </b>
                        <small>{after && i === 4 ? 'No email queued' : source}</small>
                      </li>
                    ))}
                  </ol>
                  <Source file={trace.file} line={54} code={after ? workerCode(w) : trace.scenarios[0].code} />
                  <button
                    className="textlink"
                    onClick={() => go('feature', { fid: 'F001', view: 'implementation' })}
                  >
                    Open current Mermaid diagram
                    <ArrowUpRight />
                  </button>
                </>
              ) : (
                <>
                  <div className="fdmessage">
                    <ShieldCheck /> Reply about the original delivery · Review before use
                  </div>
                  <p className="fdreply">{safe}</p>
                  <Btn icon={Copy} onClick={() => appCopy(safe)}>
                    Copy reply
                  </Btn>
                  <small>
                    Only the reply text is copied. Source paths, test IDs and account details stay internal.
                  </small>
                </>
              )}
            </div>
            <footer>
              {fixed && newVisit && !result && (
                <button
                  className="fdjump"
                  onClick={() => document.querySelector('.fdnew')?.scrollIntoView({ block: 'center' })}
                >
                  Go to visit form <ChevronDown />
                </button>
              )}
              {fixed && !newVisit ? (
                <Btn kind="primary" onClick={() => switchVisit(true)}>
                  Verify on the new build <ArrowRight />
                </Btn>
              ) : (
                <Btn kind="primary" onClick={() => (c.stage ? go('case') : act('report'))}>
                  {!c.stage && newVisit && !billing
                    ? 'Review original issue'
                    : !c.stage
                      ? 'Report & investigate'
                      : fixed
                        ? 'View updated context'
                        : 'Resume ' + w.id}{' '}
                  <ArrowRight />
                </Btn>
              )}
              <small>
                {!c.stage
                  ? 'Links to the known bug · No customer data shared'
                  : fixed
                    ? 'Demo release · ' + w.revision
                    : 'Saved in this demo · ' + w.steps[c.stage]}
              </small>
            </footer>
          </aside>
        )}
      </div>
    </div>
  );
}

function briefFor(c) {
  return {
    case: w.id,
    base_revision: c.stale ? w.baseline : buildOf(w, c),
    expires_on: 'Source revision change',
    task: 'Patch the missing-recipient behavior and test the warning.',
    owner_rule: { id: w.rule, version: record(w.rule).version, text: record(w.rule).body },
    decision: record(w.decision).body,
    source: trace.file + ':54',
    observed: 'A visit without a site contact queued one email to billing.',
    reproduction: { primaryContact: null, hasBillingContact: true, sendConfirmation: true },
    evidence: [w.test + ' failed on ' + w.run, 'No browser assertion for the warning'],
    protect: [
      'F144-007 · Legitimate receipts must reach billing',
      'Keep the visit scheduled',
      ...(c.extra ? ['A duplicate event should leave only one flag.'] : []),
    ],
    authority: 'Propose code and tests only. Human approval required.',
  };
}
function Action({ doIt, children, icon: Icon = ArrowRight, disabled = false, subtle = false }) {
  return (
    <Btn kind={subtle ? '' : 'primary'} disabled={disabled} onClick={doIt}>
      {children}
      <Icon />
    </Btn>
  );
}
function Person({ name, role, children }) {
  return (
    <div className="cxperson">
      <span className={'cxavatar ' + (name === actor.engineer ? 'lena' : name === actor.qa ? 'qa' : '')}>
        {who(name)}
      </span>
      <div className="grow">
        <b>{name}</b>
        <small>{role}</small>
      </div>
      {children}
    </div>
  );
}
function Panel({ name, icon: Icon, action, children, extra = '' }) {
  return (
    <section className={'cxpanel ' + extra}>
      <div className="cxph">
        {Icon && <Icon />}
        <h3>{name}</h3>
        <span className="grow" />
        {action}
      </div>
      {children}
    </section>
  );
}
function Notice({ good, children }) {
  return (
    <div className={'cxnote ' + (good ? 'ok' : '')}>
      {good ? <CircleCheck /> : <AlertTriangle />}
      <div>{children}</div>
    </div>
  );
}
function RightRail({ c, step, act, live }) {
  const { go, open } = useApp();
  return (
    <aside className="cxrail">
      <Panel name="Case details" icon={Inbox}>
        <div className="cxdetails">
          {[
            ['Feature', 'Schedule a service visit', () => go('feature', { fid: w.feature })],
            ['Rule', w.rule + ' · Missing contact', () => open('entry', w.rule)],
            ['Work item', w.work, () => open('entry', w.work)],
            ['Source', 'Visit confirmation', () => go('visit')],
          ].map(([label, title, link]) => (
            <div key={label}>
              <small>{label}</small>
              <button onClick={link}>
                {title}
                <ArrowUpRight />
              </button>
            </div>
          ))}
          <div>
            <small>{c.released ? 'Released' : 'Base revision'}</small>
            <code>{c.released ? w.revision : buildOf(w, c)}</code>
          </div>
        </div>
      </Panel>
      <Panel name="Activity" icon={History}>
        <ol className="cxactivity">
          {c.events.map((e, i) => (
            <li key={c.events.length - i}>
              <small>
                {e.actor} · {e.at.split(', ').pop()}
              </small>
              <b>{e.text}</b>
              {e.detail && <p>{e.detail}</p>}
            </li>
          ))}
        </ol>
      </Panel>
      {live && step >= 2 && step <= 5 && !c.moved && (
        <details className="cxexperiment">
          <summary>Try a revision change</summary>
          <p>Simulate another merge on the base branch. The previous brief, patch and approvals will expire.</p>
          <Btn icon={GitBranch} onClick={() => act('expire')}>
            Simulate new revision
          </Btn>
        </details>
      )}
      {c.runs.length > 0 && (
        <button
          className="textlink"
          onClick={() =>
            download(
              { case: w.id, activity: c.events, runs: c.runs, release: c.released ? w.revision : null },
              w.id + '-history',
            )
          }
        >
          Export case history <ArrowRight />
        </button>
      )}
    </aside>
  );
}
function Intent({ c, act, live }) {
  const { go, open } = useApp();
  const [note, write] = useState('');
  return (
    <>
      <Panel name="Intent and evidence" icon={Workflow} action={<span className="cxid">{w.baseline}</span>}>
        <div className="cxcompare">
          {[
            [Scale, 'Owner decision', record(w.rule).body, w.rule, () => open('entry', w.rule)],
            [
              CodeXml,
              'Worker behavior',
              'The worker substitutes the billing contact before checking the shared policy.',
              'Line 54',
              () => go('visit', { place: 'delivery', trace: 'yes' }),
            ],
            [
              FlaskConical,
              'Recorded result',
              'The visit was saved. One email was queued. The test never checked for a warning.',
              w.run,
              () => open('entry', w.test),
            ],
          ].map(([I, label, desc, key, fn]) => (
            <button key={key} onClick={fn}>
              <I />
              <span className="grow">
                <b>{label}</b>
                <p>{desc}</p>
              </span>
              <span>
                {key}
                <ArrowUpRight />
              </span>
            </button>
          ))}
        </div>
      </Panel>
      <Panel
        name="Owner review"
        icon={UserRoundCheck}
        action={
          c.stage > 1 ? (
            <Badge>Approved</Badge>
          ) : (
            <Badge tone="amber">{c.hold ? 'On hold' : 'Decision needed'}</Badge>
          )
        }
      >
        <div className="cxpad">
          <Person name={actor.owner} role="Product owner · Dispatch" />
          <h3>Keep the existing rule?</h3>
          <p>
            Save the appointment, flag the missing contact and send no email. Payment receipts must still go to
            the verified billing contact.
          </p>
          {live ? (
            <>
              <label>
                Review note{' '}
                <input
                  placeholder="Optional reason or question"
                  value={note}
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              {c.hold && (
                <Notice>
                  Work is paused. Confirm the rule to resume this example. No proposal can run while it is on
                  hold.
                </Notice>
              )}
              <div className="cxactions">
                {!c.hold && (
                  <Btn onClick={() => act('hold', note.trim() || 'Confirm recipient policy with Dispatch.')}>
                    Pause for review
                  </Btn>
                )}
                <Action
                  doIt={() => act('confirm', note.trim() || 'Keep billing and service notifications separate.')}
                >
                  Keep rule & prepare brief
                </Action>
              </div>
            </>
          ) : (
            <Notice good>{c.reason}</Notice>
          )}
        </div>
      </Panel>
    </>
  );
}
function DiffFiles({ c, expanded = true }) {
  return (
    <div className="cxdiffs">
      {patchFiles(w, c).map((file, index) => (
        <details key={file.file} open={expanded && index === 0}>
          <summary>
            <ChevronRight />
            <code>{file.file}</code>
            <span className="grow" />
            <b>+{file.add.length}</b>
            {file.remove?.length > 0 && <em>−{file.remove.length}</em>}
          </summary>
          <div className="cxcode">
            {[
              ['del', file.remove, '−'],
              ['add', file.add, '+'],
              ['keep', file.keep, ' '],
            ].map(([cls, rows, sign]) =>
              rows?.map((line, i) => (
                <div className={cls} key={cls + i}>
                  <span>{file.line + i + (cls === 'keep' ? file.add.length : 0)}</span>
                  <span>{sign}</span>
                  <code>{line}</code>
                </div>
              )),
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
function Proposal({ c, act, live, busy, run }) {
  const { copy, go } = useApp();
  const brief = JSON.stringify(briefFor(c), null, 2);
  const shared = c.patch === 'shared';
  return (
    <>
      {c.stale && (
        <Notice>
          <b>
            Brief expired · {w.baseline} → {w.moved}
          </b>
          <p>
            An unrelated change added logging to the worker. The lookup and its inputs are unchanged. The rule
            is unchanged. Rebuild the brief before generating a new patch.
          </p>
          <Btn onClick={() => act('refresh')} icon={RefreshCw}>
            Refresh brief
          </Btn>
        </Notice>
      )}
      {c.extra && (
        <Notice good>
          <b>Engineering requested a change</b>
          <p>{c.feedback}</p>
        </Notice>
      )}
      <Panel
        name="Revision-bound brief"
        icon={LockKeyhole}
        action={
          <Badge tone={c.stale ? 'amber' : c.released ? 'gray' : 'blue'}>
            {c.stale ? 'Expired' : c.released ? 'Archived' : buildOf(w, c)}
          </Badge>
        }
      >
        <div className="cxpad">
          {!c.proposal && (
            <>
              <p>
                Only the disputed behavior and its dependencies go to the coding agent. The agent can propose
                changes. It cannot approve or release them.
              </p>
              <div className="cxscope">
                <div>
                  <b>Included</b>
                  <p>
                    Approved rule and rationale, worker method, failed assertion, missing warning check and
                    billing exception.
                  </p>
                </div>
                <div>
                  <b>Excluded</b>
                  <p>Customer details, email addresses, stale agent notes and unrelated feature records.</p>
                </div>
              </div>
            </>
          )}
          <details className="cxjson">
            <summary>Inspect agent input · ~{Math.ceil(brief.length / 4)} tokens</summary>
            <pre>{brief}</pre>
            <Btn icon={Copy} onClick={() => copy(brief)}>
              Copy JSON
            </Btn>
          </details>
          {live && !c.proposal && !c.stale && (
            <div className="cxactions">
              <Action disabled={busy} doIt={() => run('generate')} icon={Sparkles}>
                {busy ? 'Preparing patch…' : 'Generate AI proposal'}
              </Action>
            </div>
          )}
        </div>
      </Panel>
      {c.proposal && (
        <Panel
          name={shared ? 'Shared policy experiment' : 'AI proposal · v' + c.attempt}
          icon={shared ? Network : Sparkles}
          action={<Badge tone={shared ? 'amber' : 'purple'}>{shared ? 'Alternative' : 'Proposed'}</Badge>}
        >
          <div className="cxpad">
            <h3>
              {shared
                ? 'Block billing recipients in the shared policy'
                : 'Stop the fallback inside the visit worker'}
            </h3>
            <p>
              {shared
                ? 'This changes all ' +
                  linked +
                  ' callers, including invoice receipts. It does not tell Dispatch when a visit needs follow-up.'
                : 'Keep the scheduled visit, flag the missing contact and stop before sending. The shared notification policy stays unchanged for all ' +
                  linked +
                  ' callers.'}
            </p>
            <DiffFiles c={c} />
            {live && (
              <>
                <button className="textlink" onClick={() => go('shared', { part: 'part0' })}>
                  Inspect {linked} shared callers <ArrowUpRight />
                </button>
                <div className="cxactions">
                  <Btn onClick={() => act('switch')}>
                    {shared ? 'Use worker fix' : 'Try shared policy instead'}
                  </Btn>
                  <Action doIt={() => act('test')}>Open test replay</Action>
                </div>
              </>
            )}
          </div>
        </Panel>
      )}
    </>
  );
}
function Replay({ c, act, live, busy, run }) {
  const checks = suiteFor(w, c),
    result = c.run && !busy ? c.run : null;
  const [focused, focus] = useState(null);
  return (
    <>
      <Panel
        name="Sandbox replay"
        icon={FlaskConical}
        action={
          <Badge tone={result ? (result.passed ? 'green' : 'red') : 'blue'}>
            {result ? result.id + ' · ' + (result.passed ? 'Passed' : 'Failed') : busy ? 'Running' : 'Ready'}
          </Badge>
        }
      >
        <div className="cxrunhead">
          <div>
            <small>Original build</small>
            <b>
              {w.baseline} · {w.run}
            </b>
          </div>
          <ArrowRight />
          <div>
            <small>Candidate v{c.attempt}</small>
            <b>{c.patch === 'worker' ? 'Visit worker' : 'Shared policy'}</b>
          </div>
        </div>
        <div className="cxmatrix">
          <div className="cxcols">
            <span>Test case</span>
            <span>Before</span>
            <span>Candidate</span>
          </div>
          {checks.map((t) => (
            <div key={t.id}>
              <button
                className="cxcols"
                aria-expanded={focused === t.id}
                onClick={() => focus(focused === t.id ? null : t.id)}
              >
                <span>
                  <ChevronRight />
                  <span>
                    {t.title}
                    <small>
                      {t.id} · {t.type}
                    </small>
                  </span>
                </span>
                <span>
                  <Badge>{t.baseline}</Badge>
                </span>
                <span>
                  <Badge tone={result ? (t.failed ? 'red' : 'green') : 'gray'}>
                    {result ? (t.failed ? 'Failed' : 'Passed') : busy ? 'Running' : 'Pending'}
                  </Badge>
                </span>
              </button>
              {focused === t.id && (
                <div className="cxcheck">
                  <p>{t.expected}</p>
                  <pre>{t.code}</pre>
                  {result && (
                    <p>
                      {t.failed ? t.globalFail : 'Matched the expected result.'} · {t.time}
                    </p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="cxpad" aria-live="polite">
          {result ? (
            <>
              {result.passed ? (
                <Notice good>
                  <b>
                    {checks.length} of {checks.length} checks passed
                  </b>
                  <p>The visible warning is now asserted. Unrelated coverage gaps stay open.</p>
                </Notice>
              ) : (
                <Notice>
                  <b>Release blocked · {result.failures.length} regressions</b>
                  {checks
                    .filter((t) => t.failed)
                    .map((t) => (
                      <p key={t.id}>{t.globalFail}</p>
                    ))}
                </Notice>
              )}
            </>
          ) : (
            <p>
              Replay the recorded scenario and related checks with synthetic data. Click a row to see its
              assertion.
            </p>
          )}
          {live && (
            <div className="cxactions">
              <Action doIt={() => run('replay')} disabled={busy} icon={Play} subtle={!!result}>
                {busy ? 'Replaying cases…' : result ? 'Run again' : 'Run replay'}
              </Action>
              {result &&
                (result.passed ? (
                  <Action doIt={() => act('review')}>Request approvals</Action>
                ) : (
                  <Action doIt={() => act('switch')}>Restore worker fix</Action>
                ))}
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}
function Approvals({ c, act, live }) {
  const [feedback, type] = useState(false);
  return (
    <>
      <Panel
        name="Approval record"
        icon={UserRoundCheck}
        action={
          <Badge tone="blue">
            v{c.attempt} · {c.run.id}
          </Badge>
        }
      >
        <div className="cxpad">
          <p>
            Each review is a separate simulated role. A new patch invalidates technical sign-offs and requires a
            fresh test run.
          </p>
          {[
            [actor.owner, 'Product owner', 'Existing rule confirmed. ' + c.reason, true],
            [
              actor.engineer,
              'Engineer',
              'Verify the worker change, the early return and the unchanged billing policy.',
              c.engineer,
              'engineer',
              'Approve code',
            ],
            [
              actor.qa,
              'QA lead',
              'Accept ' +
                c.run.total +
                ' passing checks, including a visible warning and a billing regression test.',
              c.qa,
              'qa',
              'Accept test evidence',
            ],
          ].map(([name, role, detail, done, key, title]) => (
            <div key={name} className="cxsign">
              <Person name={name} role={role}>
                {done ? (
                  <Badge>Approved</Badge>
                ) : (
                  <Btn onClick={() => act(key)} icon={Check}>
                    {title}
                  </Btn>
                )}
              </Person>
              <p>{detail}</p>
              {key === 'engineer' && <DiffFiles c={c} expanded={false} />}
              {key === 'qa' && (
                <details className="cxjson">
                  <summary>Review exact assertions</summary>
                  {suiteFor(w, c).map((t) => (
                    <div className="cxcheck" key={t.id}>
                      <b>{t.title}</b>
                      <pre>{t.code}</pre>
                    </div>
                  ))}
                </details>
              )}
            </div>
          ))}
          {feedback && (
            <Notice>
              <b>Add a duplicate-event check?</b>
              <p>
                The agent will add an assertion for a single follow-up flag when the same event arrives twice.
                This clears both technical approvals.
              </p>
              <Btn
                onClick={() =>
                  act(
                    'revise',
                    'Please verify that a duplicate event leaves only one follow-up flag and queues no email.',
                  )
                }
              >
                Send back to AI
              </Btn>
            </Notice>
          )}
          {live && (
            <div className="cxactions">
              {!c.extra && (
                <Btn onClick={() => type(!feedback)}>{feedback ? 'Cancel request' : 'Request changes'}</Btn>
              )}
              <Action disabled={!c.engineer || !c.qa || !ready(c)} doIt={() => act('release')}>
                Review release
              </Action>
            </div>
          )}
        </div>
      </Panel>
    </>
  );
}

function Release({ c, act, live, busy, run }) {
  return (
    <>
      <Panel
        name="Release candidate"
        icon={GitPullRequest}
        action={<Badge tone="green">{c.released ? 'Released' : 'Ready to merge'}</Badge>}
      >
        <div className="cxpad">
          <div className="cxbranch">
            <GitBranch /> fix/visit-recipient <ArrowRight /> main <span className="grow" />
            <code>v{c.attempt}</code>
          </div>
          <p>
            Merge the visit worker change, replay checks against the merged build and publish verified findings.
            Existing decisions and the original sent message stay in history.
          </p>
          <DiffFiles c={c} expanded={false} />
          <div className="cxgate">
            {[
              'Approved by ' + actor.owner + ' and ' + actor.engineer,
              c.run.total + ' checks accepted by ' + actor.qa,
              'Base revision matches ' + buildOf(w, c),
              'NotificationPolicy unchanged across ' + linked + ' callers',
            ].map((label) => (
              <div key={label}>
                <CircleCheck />
                {label}
              </div>
            ))}
          </div>
          {live ? (
            <>
              <Notice>
                Demo release only. This changes simulated evidence, documents, agent context and the linked work
                item in this browser.
              </Notice>
              <div className="cxactions">
                <Action icon={PackageCheck} disabled={busy} doIt={() => run('ship')}>
                  {busy ? 'Verifying merged build…' : 'Merge & release demo'}
                </Action>
              </div>
            </>
          ) : (
            <Notice good>
              Released at {w.revision}. Rechecked on run {w.finalRun}.
            </Notice>
          )}
        </div>
      </Panel>
    </>
  );
}
function Updated({ c }) {
  const { go, open, state } = useApp();
  const [view, choose] = useState('Records');
  const blocked = Object.keys(state.edits).filter(
    (id) => w.contextRows.some((r) => r[0] === id) || ['CASE-001', 'CASE-002', 'DOC-006'].includes(id),
  );
  const rows = [
    ...w.contextRows,
    ...(c.extra ? [['CASE-006', 'Duplicate delivery', 'Unchecked', 'One follow-up flag']] : []),
  ];
  return (
    <>
      <section className="cxsuccess">
        <CircleCheck />
        <div className="grow">
          <h2>{c.verified ? 'Verified in FD Maintain' : 'Released and rechecked'}</h2>
          <p>
            {c.run.total} checks passed on {w.revision} · Run {w.finalRun}. The owner’s rule is unchanged.
          </p>
        </div>
        <Action doIt={() => go('visit', { try: 'yes' })}>
          {c.verified ? 'Open FD Maintain' : 'Verify in FD Maintain'}
        </Action>
      </section>
      {blocked.length > 0 && (
        <Notice>
          Your edits to {blocked.join(', ')} were preserved. Check those records against the release separately.
        </Notice>
      )}
      <Panel name="Updated context" icon={Layers3} action={<span className="cxid">{w.revision}</span>}>
        <div className="cxtabs">
          {['Records', 'Agent brief', 'Support'].map((t) => (
            <button key={t} aria-pressed={view === t} onClick={() => choose(t)}>
              {t}
            </button>
          ))}
        </div>
        {view === 'Records' ? (
          <>
            <div className="cxupdated">
              <div>
                <span>Linked record</span>
                <span>Before</span>
                <span>After</span>
              </div>
              {rows.map(([id, title, before, after]) => (
                <button key={id} onClick={() => open('entry', id)}>
                  <span>
                    {title}
                    <small>{id}</small>
                  </span>
                  <span>{before}</span>
                  <span>
                    {blocked.includes(id) ? 'Local edit preserved' : after}
                    <ChevronRight />
                  </span>
                </button>
              ))}
            </div>
            <div className="cxpad">
              <small>
                CASE-004 remains open. A timeout after the provider accepts a message still needs separate
                coverage.
              </small>
            </div>
          </>
        ) : view === 'Agent brief' ? (
          <div className="cxpad">
            <h3>Old brief expired</h3>
            <p>
              Future agents start at {w.revision}. The failed run remains available in history. The previous
              implementation is no longer presented as current.
            </p>
            <Source
              file="F001.json"
              code={JSON.stringify(
                {
                  revision: w.revision,
                  decision: w.rule,
                  run: w.finalRun,
                  observed: 'No unintended email. Dispatcher sees a warning.',
                  verified_tests: suiteFor(w, c).map((t) => t.id),
                  open_gaps: ['CASE-004'],
                  guidance: c.updates['NOTE-002']?.body || 'Check local edits.',
                },
                null,
                2,
              )}
            />
            <Btn onClick={() => go('feature', { fid: w.feature, persona: 'AI agent' })}>
              Open agent memory <ArrowUpRight />
            </Btn>
          </div>
        ) : (
          <Support />
        )}
      </Panel>
      <div className="cxlinks">
        {[
          ['Implementation', 'implementation', CodeXml],
          ['Test evidence', 'tests', FlaskConical],
          ['Documents', 'docs', BookOpen],
          ['Change history', 'history', History],
        ].map(([name, view, I]) => (
          <Btn key={view} icon={I} onClick={() => go('feature', { fid: w.feature, view })}>
            {name}
          </Btn>
        ))}
      </div>
    </>
  );
}
function Support() {
  const { copy } = useApp();
  return (
    <div className="cxpad">
      <h3>Follow-up ready for review</h3>
      <p>
        Dispatch can now explain the change without including internal details. The original email cannot be
        recalled by this fix.
      </p>
      <div className="fdreply">{w.supportAfter}</div>
      <div className="cxactions">
        <Btn icon={Copy} onClick={() => copy(w.supportAfter)}>
          Copy reply
        </Btn>
      </div>
    </div>
  );
}
const phases = [null, Intent, Proposal, Replay, Approvals, Release, Updated];
const labels = [
  '',
  'Confirm the intended behavior',
  'Review the AI proposal',
  'Replay the disputed behavior',
  'Review the change',
  'Release the worker fix',
  'See what changed',
];
export function CaseFlow() {
  const { c, act, route, go, replace } = useCycle();
  const step = Math.min(c.stage, Math.max(1, Number.parseInt(route.step, 10) || c.stage));
  const [busy, set] = useState(false),
    timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    document
      .querySelector('.cxprogress [aria-current=step]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [step]);
  function run(type) {
    set(true);
    timer.current = setTimeout(
      () => {
        act(type);
        set(false);
      },
      type === 'generate' ? 650 : 1050,
    );
  }
  if (!c.stage) return <Visit />;
  const Phase = phases[step],
    live = step === c.stage;
  function show(idx) {
    if (idx === 0) go('visit');
    else {
      replace('case', { step: idx });
      window.scrollTo(0, 0);
    }
  }
  return (
    <div className="cxflow">
      <header className="cxbar">
        <button onClick={() => go('fd')}>
          <Mark size={27} />
          <b>Contexture</b>
        </button>
        <span className="cxbreadcrumb">
          <ChevronRight />
          FD Maintain
          <ChevronRight />
          {w.id}
        </span>
        <span className="grow" />
        <span className="cxdemo">Interactive demo</span>
        <Restart />
        <Btn icon={ArrowUpRight} onClick={() => go('visit')}>
          Original visit
        </Btn>
      </header>
      <div className="cxwrap">
        <div className="cxlead">
          <div>
            <div className="cxover">
              <span>{w.id}</span> {w.subject}
            </div>
            <h1>{labels[step]}</h1>
          </div>
          <Badge tone={c.released ? 'green' : c.hold ? 'amber' : 'blue'}>
            {c.released ? 'Released' : c.hold ? 'On hold' : 'In progress'}
          </Badge>
        </div>
        <nav className="cxprogress" aria-label="Incident progress">
          {w.steps.map((t, i) => (
            <button
              key={t}
              aria-current={i === step ? 'step' : undefined}
              data-done={i < c.stage}
              disabled={i > c.stage || busy}
              onClick={() => show(i)}
            >
              <span>{i < c.stage ? <Check /> : i + 1}</span>
              {t}
            </button>
          ))}
        </nav>
        {!live && (
          <div className="cxback">
            <small>Viewing a completed step · {w.steps[step]}</small>
            <Btn onClick={() => show(c.stage)}>
              Back to {w.steps[c.stage].toLowerCase()} <ArrowRight />
            </Btn>
          </div>
        )}
        <div className="cxgrid">
          <main key={step} className="cxwork">
            <Phase c={c} live={live} act={act} run={run} busy={busy} />
          </main>
          <RightRail c={c} step={step} act={act} live={live && !busy} />
        </div>
      </div>
    </div>
  );
}
