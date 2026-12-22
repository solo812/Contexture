/*!
 * Contexture inspector — development only, link-only for private records.
 * Only display text approved for the development map is available here.
 * Read source, edit rules and review changes in the authenticated portal.
 */
(function (root) {
  'use strict';

  var KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
  var SECTION = /^[a-z0-9][a-z0-9-]{0,63}$/;
  var CREDENTIAL = /token|secret|bearer|authori[sz]ation|password|credential|api[-_]?key/i;
  var CONTROL = /[\u0000-\u001f\u007f]/;
  // Record kind -> product guide section, mirroring web/src/context-model.ts.
  var SECTIONS = {
    start: 'start', screen: 'screens', operation: 'operations', feature: 'features',
    'business-rule': 'business-rules', 'architecture-rule': 'architecture-rules',
    'agent-rule': 'agent-rules', todo: 'work', work: 'in-flight', idea: 'ideas', gap: 'gaps',
    tag: 'tags', note: 'notes', design: 'design', job: 'jobs', document: 'documents'
  };

  const scriptUrl = root.document?.currentScript?.src;
  const CSS = `
    :host{all:initial;color-scheme:light;--accent:#285DCD;--highlight:#5C58ED;--cyan:#56E1E8;--navy:#10204b;--hover:#122D70;--tint:#e8efff}
    button,aside{position:fixed;font:14px/1.55 system-ui,sans-serif;
      color:var(--ink);background:var(--paper);box-sizing:border-box;
      --paper:#fff;--ink:#172441;--muted:#50617d;--edge:#dbe3f0;--wash:#f6f8fd}
    [hidden]{display:none!important}
    button{cursor:pointer;border:0;padding:0}
    .request{position:static;background:var(--accent);color:var(--paper);border-radius:7px;padding:7px 12px;margin:8px 0;font-weight:600}
    textarea,select{width:100%;box-sizing:border-box;background:var(--wash);color:var(--ink);font:inherit;padding:8px;border:1px solid var(--edge);border-radius:6px;margin:5px 0 10px}
    button:focus-visible,a:focus-visible,summary:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
    .mark{height:32px;width:32px;border-radius:8px;background:transparent;color:white;box-shadow:0 2px 9px #122d7040}
    .mark img{display:block;width:100%;height:100%}
    @media print{:host{display:none!important}}
    .dock{position:fixed;z-index:2147482998;display:flex;align-items:center;gap:1px;
      background:var(--navy);box-shadow:0 2px 6px #122d7026,0 8px 22px #122d7021;border-radius:10px}
    .dock button{position:static;display:flex;align-items:center;justify-content:center;color:white;
      background:radial-gradient(ellipse 67% 67% at 2% 8%,#56E1E8,#56E1E8c2 38%,#56E1E800),
        radial-gradient(ellipse 85% 85% at 94% 6%,#5C58ED,#5C58EDc2 38%,#5C58ED00),
        linear-gradient(119deg,#3FA9F5 18%,#122D70);
      width:32px;height:40px;font-size:13px;font-weight:600;border-radius:9px;touch-action:none;cursor:grab}
    .dock button:hover,.dock button:focus-visible{filter:brightness(.92)}
    .dock button:active{cursor:grabbing}
    .dock img{width:28px;height:28px;pointer-events:none}
    .dock[data-edge] img{width:20px;height:20px}
    .dock[data-edge=left]{border-radius:0 10px 10px 0}
    .dock[data-edge=right]{border-radius:10px 0 0 10px}
    .dock[data-edge] button{border-radius:inherit;width:min(22px,100vw);height:min(20px,100dvh);outline-offset:-2px}
    @media(pointer:coarse){.dock[data-edge] button::after{content:"";position:absolute;inset:-6px}}
    .dock[data-edge] .hover-switch{display:none}
    .hover-switch{display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;height:40px;padding:0 6px;
      color:#c1cce0;font:600 13px/1.5 system-ui,sans-serif;cursor:pointer}
    .version{color:inherit;font:500 10px/11px system-ui,sans-serif;font-variant-numeric:tabular-nums}
    .hover-switch input{appearance:none;box-sizing:border-box;margin:0;width:36px;height:20px;
      border:1px solid #8295be;border-radius:20px;background:#52658b;cursor:pointer}
    .hover-switch input::before{content:"";display:block;width:14px;height:14px;margin:2px;
      border-radius:50%;background:white}
    .hover-switch input:checked{background:var(--cyan);border-color:var(--cyan)}
    .hover-switch:hover input{filter:brightness(1.1)}
    .hover-switch input:checked::before{transform:translateX(16px);background:var(--navy)}
    .hover-switch input:focus-visible{outline:2px solid white;outline-offset:1px}
    @media(forced-colors:active){.hover-switch input{appearance:auto}.hover-switch input::before{display:none}}
    .component{position:static;text-align:left;display:block;color:var(--accent);padding:6px 0;font-weight:600}
    aside{z-index:2147483000;inset:10px 10px 10px auto;width:min(432px,calc(100vw - 20px));border:1px solid var(--edge);
      border-radius:20px;box-shadow:0 4px 10px #122d7014,0 16px 70px #122d7033;display:flex;flex-direction:column;overflow:hidden}
    header,footer{padding:14px 20px;display:flex;align-items:center;gap:10px}
    header{border-bottom:1px solid var(--edge);font-weight:660;font-size:17px;letter-spacing:-.5px;background:linear-gradient(115deg,#eef5ff,#fff)}
    header img{width:29px;height:29px}
    header span{font-size:11px;font-weight:600;letter-spacing:.1px;padding:2px 7px;border-radius:5px;background:var(--tint);color:var(--accent)}
    .close{position:static;margin-left:auto;font-size:22px;width:32px;height:32px;line-height:1;border-radius:9px;color:var(--muted);background:#eef3f6}
    .close:hover{color:var(--ink);background:#dde8ee}
    footer{border-top:1px solid var(--edge);background:#fcfdfe}
    footer a{font-size:12px}
    .feedback-link{color:white;background:var(--accent);padding:8px 11px;border-radius:8px;text-decoration:none;font-size:13px}
    .feedback-link:hover,.request:hover{background:var(--hover)}
    .body{overflow:auto;overscroll-behavior:contain;padding:21px 23px;flex:1;overflow-wrap:anywhere}
    h1,h2,p{margin:0 0 8px}
    h1{font-size:23px;line-height:1.22;letter-spacing:-.62px;margin-bottom:12px}
    h2,summary{font-size:14px;font-weight:650}
    .label{color:var(--accent);font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.15px;margin-bottom:7px}
    details{border:1px solid var(--edge);border-radius:12px;margin:10px 0;background:var(--paper);padding:0 13px}
    details[open]{padding-bottom:10px}
    summary{cursor:pointer;padding:11px 0;list-style:none;display:flex;align-items:center;gap:8px;letter-spacing:-.1px}
    summary::-webkit-details-marker{display:none}
    summary::after{content:'';flex:none;margin:0 5px 2px auto;border:solid var(--muted);border-width:0 1.5px 1.5px 0;width:6px;height:6px;transform:rotate(45deg)}
    details[open]>summary::after{transform:rotate(225deg);margin-bottom:-3px}
    summary:hover{color:var(--accent)}
    details details{background:var(--wash);border:0}
    details:has(>label) label{display:block;font-size:13px;font-weight:600}
    textarea,select{font-size:14px;font-weight:400}
    .request-links{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin:6px 0}
    .request-links button{color:var(--accent);background:var(--tint);font-size:13px}
    article{margin:12px 0}
    article+article{border-top:1px solid var(--edge);padding-top:14px}
    .rule-filter{position:sticky;top:0;z-index:1;background:var(--paper);padding:4px 0;display:grid;gap:4px}
    .rule-filter input{background:#f7f9fb;padding:8px 10px;font:inherit;color:var(--ink);border:1px solid var(--edge);border-radius:8px;min-width:0}
    .rule-filter input:focus-visible{outline:2px solid var(--accent)}
    .small{color:var(--muted);font-size:12px}
    a{color:var(--accent);font-weight:600;font-size:13px;text-underline-offset:3px}
    ol{padding:0;list-style:none;counter-reset:steps}
    li{background:var(--wash);padding:10px 12px;border-radius:8px;counter-increment:steps}
    li:before{content:counter(steps) ". ";color:var(--accent);font-weight:700}
    li+li{margin-top:16px;position:relative}
    li+li:after{position:absolute;content:"↓";top:-20px;left:20px;color:var(--accent)}
    .gap{border-left:3px solid #db982d;padding:5px 10px;background:var(--wash)}
    :host([data-contexture-blade]:not([popover])){position:fixed;inset:0 auto auto 0;width:1px;height:1px;pointer-events:none}
    .picker,.ring{position:absolute;z-index:inherit}
    .picker{pointer-events:auto}
    .ring{border-radius:7px;outline:2px solid var(--highlight);
      background:color-mix(in srgb,var(--highlight) 5%,transparent);pointer-events:none}
    .mark.warn{background:#a64008;box-shadow:0 0 0 3px #ffce9c}
    .boundary{border-radius:9px;padding:12px;background:var(--wash);margin:12px 0}
    .boundary.warn{background:#fff4e6;color:#873809}
    .tabs{display:flex;flex-wrap:wrap;gap:4px;margin:12px 0;padding:4px;border-radius:10px;background:var(--wash)}
    .tabs button{position:static;padding:6px 10px;font-weight:600;font-size:13px;color:var(--muted);background:none;border-radius:7px}
    .tabs button[aria-pressed=true]{color:var(--accent);background:white;box-shadow:0 1px 4px #122d701c}
    footer{flex-wrap:wrap;justify-content:space-between}
    footer .request{color:#8a4509;background:#fff2df;text-decoration:none;font-size:12px;margin:0}
    .rid{color:var(--muted);font-size:11px;font-weight:500;letter-spacing:.3px;margin-left:6px;white-space:nowrap}
    .badge{display:inline-block;margin:0 0 5px;padding:1px 7px;border-radius:5px;font-size:11px;font-weight:700;background:#fff4e6;color:#873809}
    .feature{color:var(--muted);font-size:13px;margin:0 0 10px}
    .feature a{font-size:13px}
    details.differs{border:0;margin:6px 0;padding:0}
    details.differs summary{font-size:12px;color:var(--muted)}
    @media(max-width:500px){aside[aria-label]{inset:0;width:100%;border-radius:0}.body{padding:15px}footer,header{padding:10px 15px}}
  `;

  function isLoopbackHost(host) {
    host = String(host || '').toLowerCase();
    return host === 'localhost' || host === '[::1]' || host === '::1' || /^127(\.\d{1,3}){3}$/.test(host);
  }

  function refuseCredentials(object, where) {
    Object.keys(object).forEach(function (name) {
      if (CREDENTIAL.test(name)) {
        throw new Error('Contexture blade: "' + name + '" in ' + where + ' looks like a credential; ' +
          'tokens never belong in consumer source or URLs');
      }
    });
  }

  /** Origin of a loopback portal root URL, or throws. */
  // Name the setting and the value, never a credential inside it.
  function portalOrigin(value, name) {
    name = typeof name === 'string' && name ? name : 'portal';
    var url, shown = /@/.test(String(value)) ? '(value hidden: it contains credentials)' : JSON.stringify(String(value).slice(0, 200));
    var fail = function (reason) { return new Error('Contexture blade: the ' + name + ' setting has ' + shown + ', which ' + reason); };
    try { url = new URL(String(value)); } catch (error) { throw fail('is not an absolute URL'); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw fail('must use http or https');
    if (url.username || url.password) throw fail('must not contain credentials');
    if (!isLoopbackHost(url.hostname)) throw fail('must be a local (loopback) address');
    if (url.pathname !== '/' || url.search || url.hash) throw fail('must be the site root, with no path, query or fragment');
    return url.origin;
  }

  function normalizeScope(input) {
    var scope = {};
    ['repo', 'worktree', 'product'].forEach(function (name) {
      var value = input && input[name];
      if (typeof value !== 'string' || !KEY.test(value)) throw new Error('Contexture blade: invalid ' + name);
      scope[name] = value;
    });
    return scope;
  }

  // Only declarative, whole-cent comparisons. No selectors, host callbacks or
  // expressions from the map. The input and actor never become link parameters.
  function boundarySpec(rule) {
    if (rule == null) return null;
    if (!Number.isSafeInteger(rule.cents) || rule.cents < 0 || typeof rule.actor !== 'string' || !KEY.test(rule.actor) ||
        !['>','>='].includes(rule.approved) || !['>','>='].includes(rule.implemented))
      throw Error('Contexture blade: invalid local comparison');
    const paths=rule.paths;
    if(paths!=null && (typeof paths.yes!=='string'||typeof paths.no!=='string'||
        !KEY.test(paths.yes)||!KEY.test(paths.no)||paths.yes===paths.no))
      throw Error('Contexture blade: provide two distinct reviewed path keys');
    return {actor:rule.actor,cents:rule.cents,approved:rule.approved,implemented:rule.implemented,
      paths:paths?{yes:paths.yes,no:paths.no}:null,
      yes:String(rule.yes||'Approval required').slice(0,100),no:String(rule.no||'Proceed').slice(0,100)};
  }
  function compare(rule,value,actor) {
    if (!rule || actor !== rule.actor || !/^\d{1,12}(\.\d{1,2})?$/.test(value)) return null;
    const [whole,fraction='']=String(value).split('.');
    const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    const match=op=>op==='>'?cents>rule.cents:cents>=rule.cents;
    return {approved:match(rule.approved),implemented:match(rule.implemented),
      mismatch:match(rule.approved)!==match(rule.implemented)};
  }

  // A single source rule can govern several different decisions, even on one step.
  // Only explicitly authored screen decisions span hidden states of a route.
  const categories = ['Access','Validation','AI','Matching','Choice','Eligibility','Persistence','Recovery'];
  function workflow(input,placement,kind) {
    const items=input.decisions ?? [];
    if (!Array.isArray(items) || (items.length && (placement || kind!=='screen')))
      throw Error('Contexture blade: put decisions on a page screen');
    const keys=new Set();
    return items.map(item=>{
      const {key,stage,category,rule,title,note,placements=[]}=item;
      refuseCredentials(item,'decision');
      const valid=(v,n)=>typeof v==='string' && v.trim() && v.length<=n && !CONTROL.test(v);
      if (!valid(key,64) || !KEY.test(key) || keys.has(key) || !valid(stage,100) ||
          !categories.includes(category) || !valid(rule,100) || !/^[a-z0-9][a-z0-9._-]*$/i.test(rule) ||
          !valid(title,160) || !valid(note,500) || !Array.isArray(placements) ||
          !placements.every(p=>valid(p,64) && KEY.test(p)))
        throw Error('Contexture blade: invalid or duplicate workflow decision');
      keys.add(key);
      return {key,stage,category,rule,title,note,placements};
    });
  }

  /** A curated mapping entry. Scope is inherited from the script and cannot be overridden. */
  function todoLabel(text) {
    return typeof text === 'string' && text.trim() === text && text.length > 0 && text.length <= 100 &&
      !CONTROL.test(text) && !/[@<>\\]|:\/\/|www\.|\b(?:bearer|password|secret|token|api[-_ ]?key)\s*[:= ]\s*\S+/i.test(text);
  }
  function normalizeEntry(input) {
    if (!input || typeof input !== 'object') throw new Error('Contexture blade: a mapping entry must be an object');
    refuseCredentials(input, 'a mapping entry');
    ['repo', 'worktree', 'product', 'portal'].forEach(function (name) {
      if (name in input) throw new Error('Contexture blade: entries inherit ' + name + ' from the script tag');
    });
    var id = input.id;
    if (typeof id !== 'string' || !id || id.length > 512 || CONTROL.test(id)) throw new Error('Contexture blade: invalid record id');
    var kind = typeof input.kind === 'string' ? input.kind : '';
    var section = typeof input.section === 'string' && input.section ? input.section : (SECTIONS[kind] || kind);
    if (!SECTION.test(section)) throw new Error('Contexture blade: entry needs a valid kind or section');
    const placement = input.placement ?? '';
    if (typeof placement !== 'string' || (placement && !KEY.test(placement))) throw new Error('Contexture blade: invalid placement');
    const anchor = input.anchor || '';
    if (anchor && (!placement || typeof anchor !== 'string' ||
        !/^(?:(?:id|class):[A-Za-z][\w-]{0,79}|data:[A-Za-z][\w-]{0,79}(?:=[\w-]{1,80})?|(?:term|heading|cell|action|caption):[^\x00-\x1f]{1,100})$/.test(anchor)))
      throw Error('Contexture blade: invalid component anchor');
    const coverage = (input.coverage || []).map(item => {
      refuseCredentials(item, 'coverage');
      if (!['Unit','Integration','UI'].includes(item.level) || !item.assertion || typeof item.assertion !== 'string')
        throw new Error('Contexture blade: missing test level or assertion');
      if(!['always','yes','no'].includes(item.branch??'always'))throw Error('Contexture blade: invalid test branch');
      return {level:item.level, assertion:item.assertion.slice(0,500),branch:item.branch??'always',
        result: typeof item.result === 'string' ? item.result.slice(0,200) : 'Run unknown'};
    });
    return {
      anchor, navigation: !placement && input.navigation === true,
      ...(input.todos?.length ? {todos:input.todos.map(({id,title})=>{
        if (typeof id !== 'string' || !/^todo:[\w-]{1,150}$/.test(id) || !todoLabel(title))
          throw Error('Contexture blade: invalid to-do link');
        return {id,title};
      })} : {}),
      calculations: (input.calculations || []).map(item => {
        refuseCredentials(item,'calculation');
        if (typeof item.label !== 'string' || !item.label.trim() ||
            typeof item.explanation !== 'string' || !item.explanation.trim() ||
            item.label.length > 100 || item.explanation.length > 500)
          throw Error('Contexture blade: invalid calculation');
        return {label:item.label, explanation:item.explanation};
      }),
      placement, coverage, decisions:workflow(input,placement,kind), boundary: boundarySpec(input.boundary),
      trace: (input.trace || []).slice(0,32).map(item=>{
        if (!['UI','API','Job'].includes(item.layer) || !['always','yes','no'].includes(item.branch||'always') ||
          typeof item.step!=='string' || !item.step.trim()) throw Error('Contexture blade: invalid trace step');
        return {layer:item.layer,step:item.step.slice(0,320),branch:item.branch||'always'};
      }),
      usages: (input.usages || []).map(value => {
        if (typeof value !== 'string' || !value || CONTROL.test(value)) throw new Error('Contexture blade: invalid usage');
        return value.slice(0, 250);
      }),
      gap: typeof input.gap === 'string' ? input.gap.slice(0,500) : '',
      steps: (input.steps || []).filter(step=>typeof step === 'string').slice(0,32).map(step=>step.slice(0,500)),
      id: id, kind: kind, section: section,
      path: typeof input.path === 'string' && SECTION.test(input.path) ? input.path : '',
      title: typeof input.title === 'string' ? input.title.slice(0, 200) : '',
      note: typeof input.note === 'string' ? input.note.slice(0, 500) : ''
    };
  }

  /** Private portal route for the scope, or for one record in it. No credentials, ever. */
  function recordUrl(config, entry) {
    var params = new URLSearchParams();
    params.set('repo', config.scope.repo);
    params.set('worktree', config.scope.worktree);
    params.set('product', config.scope.product);
    if (entry) {
      params.set('section', entry.section);
      params.set('id', entry.id);
      if (entry.path) params.set('path',entry.path);
    }
    return config.portal + '/#guide?' + params.toString();
  }

  function reportUrl(config,entry) {
    const params=new URLSearchParams({...config.scope,section:'cases',id:entry.id});
    if(entry.placement)params.set('path',entry.placement);
    return config.portal+'/#atlas?'+params;
  }

  function segments(path) {
    return String(path || '/').split(/[?#]/)[0].split('/').filter(Boolean);
  }

  // Route grammar: a path template, `:param`, an optional last `:param?` or a
  // trailing `*`, then an optional query condition such as `?view=history`.
  // Conditions are name=value pairs joined by `&`; a `:name` value means any.
  // The query starts at the first `?` that is followed by `name=`.
  var parsedRoutes = new Map();
  function parseRoute(pattern) {
    if (parsedRoutes.has(pattern)) return parsedRoutes.get(pattern);
    if (typeof pattern !== 'string' || pattern.charAt(0) !== '/' || pattern.length > 500 || CONTROL.test(pattern))
      throw new Error('Contexture blade: route patterns start with "/"');
    var at = pattern.search(/\?(?=[A-Za-z_][\w.-]*=)/);
    var path = at < 0 ? pattern : pattern.slice(0, at), query = at < 0 ? '' : pattern.slice(at + 1);
    if (/\?(?!$)/.test(path) || (/\?$/.test(path) && !/\/:[^/?]+\?$/.test(path)))
      throw new Error('Contexture blade: only a parameter in the last segment can be optional in ' + pattern);
    var conditions = query ? query.split('&').map(function (pair) {
      var m = pair.match(/^([A-Za-z_][\w.-]*)=(:[A-Za-z_]\w*|[\w.~-]+)$/);
      if (!m) throw new Error('Contexture blade: invalid query condition "' + pair + '" in ' + pattern);
      return [m[1], m[2].charAt(0) === ':' ? null : m[2]];
    }) : [];
    var want = segments(path), rest = want[want.length - 1] === '*';
    if (rest) want.pop();
    var parsed = { path: path, optional: /\?$/.test(path), rest: rest, want: want, conditions: conditions };
    parsedRoutes.set(pattern, parsed);
    return parsed;
  }

  // An address that ends in a record number or GUID also reaches a page whose
  // record route leaves that number out.
  var RECORD_NUMBER = /^(?:\d{1,19}|[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})$/i;

  /**
   * Most specific pattern wins: literal segments, then `:param`, then a trailing
   * `*`. On equal paths a matching query value wins over any value, and both win
   * over the bare path. Controls mapped on the bare path stay available on its tabs.
   */
  function matchRoute(routes, path, ignoreCase) {
    var address = String(path || '/').split('#')[0], q = address.indexOf('?');
    var params = new URLSearchParams(q < 0 ? '' : address.slice(q + 1));
    var same = function (a, b) { return a === b || (ignoreCase && a.toLowerCase() === b.toLowerCase()); };
    var values = function (name) {
      var found = [];
      params.forEach(function (value, key) { if (same(key, name)) found.push(value); });
      return found;
    };
    function attempt(parts) {
      var best = null, patterns = [], scored = [];
      Object.keys(routes || {}).forEach(function (pattern) {
        var route = parseRoute(pattern), want = route.want.slice(), score = route.rest ? 0 : 1;
        // `:id?` also matches the address without it.
        if (route.optional && parts.length === want.length - 1) want.pop();
        if (route.rest ? parts.length < want.length : parts.length !== want.length) return;
        for (var index = 0; index < want.length; index++) {
          if (want[index].charAt(0) === ':') score += 2;
          else if (same(want[index], parts[index])) score += 4;
          else return;
        }
        var extra = 0;
        for (var c = 0; c < route.conditions.length; c++) {
          var name = route.conditions[c][0], value = route.conditions[c][1], found = values(name);
          if (value === null ? !found.length : !found.some(function (v) { return same(v, value); })) return;
          extra += value === null ? 1 : 2;
        }
        var rank = [score, extra];
        scored.push({ pattern: pattern, route: route, rank: rank });
        if (!best || rank[0] > best[0] || (rank[0] === best[0] && rank[1] > best[1])) { best = rank; patterns = [pattern]; }
        else if (rank[0] === best[0] && rank[1] === best[1]) patterns.push(pattern);
      });
      return { patterns: patterns, scored: scored };
    }
    var parts = segments(address), found = attempt(parts);
    if (!found.patterns.length && parts.length && RECORD_NUMBER.test(parts[parts.length - 1])) found = attempt(parts.slice(0, -1));
    var entries = [];
    found.patterns.forEach(function (pattern) { entries = entries.concat(routes[pattern]); });
    if (found.patterns.length === 1) {
      var chosen = parseRoute(found.patterns[0]);
      found.scored.forEach(function (item) {
        if (item.pattern === found.patterns[0] || item.route.path !== chosen.path || item.route.conditions.length >= chosen.conditions.length) return;
        entries = entries.concat(routes[item.pattern].filter(function (entry) { return entry.placement; }));
      });
    }
    return { patterns: found.patterns, entries: entries, ambiguous: found.patterns.length > 1 };
  }

  /**
   * Pairs of routes that reach the same addresses with the same rank: the same
   * literal segments in the same places, and query conditions that can both hold.
   * A build reports them. Partial overlaps such as /a/:x and /:y/b are left alone.
   */
  function conflicts(routes, ignoreCase) {
    var same = function (a, b) { return a === b || (ignoreCase && a.toLowerCase() === b.toLowerCase()); };
    var shapes = Object.keys(routes || {}).map(function (pattern) {
      var route = parseRoute(pattern), variants = [route.want];
      if (route.optional) variants.push(route.want.slice(0, -1));
      return { pattern: pattern, route: route, variants: variants };
    });
    function query(a, b) {
      var rank = function (list) { return list.reduce(function (n, c) { return n + (c[1] === null ? 1 : 2); }, 0); };
      if (rank(a) !== rank(b)) return false;
      return a.every(function (x) { return b.every(function (y) { return !same(x[0], y[0]) || x[1] === null || y[1] === null || same(x[1], y[1]); }); });
    }
    var found = [];
    for (var i = 0; i < shapes.length; i++) for (var j = i + 1; j < shapes.length; j++) {
      var a = shapes[i], b = shapes[j];
      if (a.route.rest || b.route.rest || !query(a.route.conditions, b.route.conditions)) continue;
      var tie = a.variants.some(function (x) {
        return b.variants.some(function (y) {
          if (x.length !== y.length) return false;
          for (var k = 0; k < x.length; k++) {
            var px = x[k].charAt(0) === ':', py = y[k].charAt(0) === ':';
            if (px !== py || (!px && !same(x[k], y[k]))) return false;
          }
          return true;
        });
      });
      if (tie) found.push([a.pattern, b.pattern]);
    }
    return found;
  }

  function clean(value, max) {
    return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
  }
  function recordIds(list, kind) {
    return Array.isArray(list) ? list.filter(function (id) {
      return typeof id === 'string' && id.length <= 512 && !CONTROL.test(id) && id.indexOf(kind + ':') === 0;
    }) : [];
  }
  /** Records published once and referenced by ID from routes. Display text only. */
  function normalizeRecords(input) {
    var records = {};
    if (input == null) return records;
    if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Contexture blade: records must be an object');
    Object.keys(input).forEach(function (id) {
      var record = input[id];
      if (!record || typeof record !== 'object' || !id || id.length > 512 || CONTROL.test(id)) throw new Error('Contexture blade: invalid record ' + id);
      refuseCredentials(record, 'a record');
      var kind = clean(record.kind, 64), section = SECTIONS[kind] || kind;
      if (!SECTION.test(section)) throw new Error('Contexture blade: record ' + id + ' needs a valid kind');
      records[id] = {
        id: id, kind: kind, section: section, title: clean(record.title, 200), note: clean(record.note, 500),
        rule: clean(record.rule, 100), features: recordIds(record.features, 'feature'),
        rules: recordIds(record.rules, 'business-rule'), operations: recordIds(record.operations, 'operation'),
        tests: (Array.isArray(record.tests) ? record.tests : []).map(function (t) { return clean(t, 200); }).filter(Boolean).slice(0, 20),
        testCount: Number.isSafeInteger(record.testCount) && record.testCount > 0 ? record.testCount : 0,
        flag: ['differs', 'drift'].includes(record.flag) ? record.flag : '', detail: clean(record.detail, 800),
        undocumented: record.undocumented === true
      };
      if (kind === 'screen' && record.hints) {
        const allowed = new Set(records[id].rules);
        const hints = new Map();
        for (const [key,list] of Object.entries(record.hints)) {
          const ids = recordIds(list,'business-rule').filter(rule=>allowed.has(rule));
          if (/^[a-z0-9]{1,7}$/.test(key) && ids.length) hints.set(key,ids);
        }
        records[id].hints = hints;
      }
    });
    return records;
  }
  // A route entry that names a record inherits its display text. Anything the
  // entry sets itself wins.
  function withRecord(entry, records) {
    var record = entry && typeof entry.id === 'string' && Object.hasOwn(records, entry.id) ? records[entry.id] : null;
    if (!record) return entry;
    var own = {};
    Object.keys(entry).forEach(function (key) {
      var value = entry[key];
      if (value === '' || value == null || value === false || (Array.isArray(value) && !value.length)) return;
      own[key] = value;
    });
    return Object.assign({ kind: record.kind, section: record.section, title: record.title, note: record.note }, own);
  }

  function normalizeConfig(options) {
    if (!options || typeof options !== 'object') throw new Error('Contexture blade: configuration is required');
    refuseCredentials(options, 'the blade configuration');
    var routes = {}, source = options.routes || {}, records = normalizeRecords(options.records);
    if (typeof source !== 'object') throw new Error('Contexture blade: routes must be an object');
    Object.keys(source).forEach(function (pattern) {
      parseRoute(pattern);
      if (!Array.isArray(source[pattern])) throw new Error('Contexture blade: each route maps to a list of entries');
      routes[pattern] = source[pattern].map(function (entry) { return normalizeEntry(withRecord(entry, records)); });
      const entries=routes[pattern], screens=entries.filter(e=>e.decisions.length);
      if (screens.length>1 || screens.some(e=>e.decisions.some(d=>d.placements.some(p=>!entries.some(x=>x.placement===p)))))
        throw Error('Contexture blade: use one workflow and mapped placements on '+pattern);
    });
    if (!['sensitive', 'insensitive'].includes(options.routeCase || 'sensitive')) throw new Error('Contexture blade: routeCase must be sensitive or insensitive');
    return {
      origins: (options.origins || []).map(function (value) { return portalOrigin(value, 'origins'); }),
      portal: portalOrigin(options.portal), scope: normalizeScope(options), routes: routes, records: records,
      routeSource: options.routeSource === 'hash' ? 'hash' : 'path', routeCase: options.routeCase || 'sensitive',
      workspace: options.workspace === 'unknown' ? 'unknown' : ''
    };
  }

  // --- Usage coverage ---------------------------------------------------------
  // Compares what a page really does with what the crawler found. Everything is decided
  // here, from the published index. Only the masked shape of something unknown ever leaves.

  // 32-bit FNV-1a of the UTF-8 text in base 36, as build.mjs writes it.
  function fingerprint(text) {
    let hash = 0x811c9dc5;
    for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193);
    return (hash >>> 0).toString(36);
  }
  const WORD = /^[a-z][a-z_-]{1,39}$/i;
  // Numbers, GUIDs and long hexadecimal parts differ per record. What is left is the application's own text.
  const VARIABLE = /[0-9a-f]{8}-?(?:[0-9a-f]{4}-?){3}[0-9a-f]{12}|(?=[0-9a-f]*\d)[0-9a-f]{8,}|\d+/gi;
  function maskKey(text) {
    const masked = String(text).replace(VARIABLE,'*').replace(/\*+/g,'*');
    return masked.length<=120 && /[a-z]{2}/i.test(masked) && /^[\w.:\-\[\]*]+$/.test(masked) ? masked : '';
  }

  // Names that widget libraries make up at run time. No source of the application holds them.
  const LIBRARY = /^[#@](?:dt-|DataTables_|select2-|s2id_|ts-|tomselect-|choices-|flatpickr|ui-id-|jstree|radix-|headlessui-|react-select-|downshift-|mui-|mce_|tox-|tiny-|cke_|ql-|g-recaptcha)/i;
  function usageIndex(usage, routes, ignoreCase) {
    const fold = text => ignoreCase ? text.toLowerCase() : text;
    const tree = {next:new Map()};
    const add = (path, mark) => {
      const want = path.split('/').filter(Boolean), rest = want.at(-1)==='*', optional = /\?$/.test(want.at(-1)||'');
      if (rest) want.pop();
      let node = tree;
      want.forEach((segment,i) => {
        if (optional && i===want.length-1) mark(node);
        const key = segment.startsWith(':') ? ':' : fold(segment);
        if (!node.next.has(key)) node.next.set(key,{next:new Map()});
        node = node.next.get(key);
      });
      if (rest) node.rest = true;
      mark(node);
    };
    (usage.actions||[]).forEach((route,i) => add(route,node => (node.actions ||= []).push(i)));
    for (const pattern of Object.keys(routes)) add(parseRoute(pattern).path,node => { node.page = true; });
    const controls = new Set(usage.controls||[]), scripts = new Set(usage.scripts||[]);
    const glob = value => new RegExp('^'+value.split('*').map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.+')+'$');
    const patterns = (usage.patterns||[]).map(glob), known = new Map();
    const ours = (usage.notOurs||[]).map(value => new RegExp(glob(value).source.replace(/\.\+\$$/,'.*$'),ignoreCase?'i':''));
    const excluded = value => ours.some(pattern => pattern.test(value));
    const decode = segment => { try { return decodeURIComponent(segment) } catch { return '' } };

    // Every way to read an address. Text wins over a parameter, as the server's routing does.
    function find(path, want) {
      const parts = segments(path).map(decode);
      let best = null, rest = null;
      const walk = (node,i) => {
        if (best) return;
        if (i===parts.length) { if (node[want]) best = node; return; }
        if (node.rest) rest = node;
        const text = node.next.get(fold(parts[i])), value = node.next.get(':');
        if (text) walk(text,i+1);
        if (value) walk(value,i+1);
      };
      walk(tree,0);
      return best || rest;
    }
    // Text the application owns stays readable. A part that can hold a customer, record or file never does.
    function mask(path) {
      let node = tree, lost = false;
      return '/'+segments(path).map(raw => {
        const part = decode(raw), text = !lost && node.next.get(fold(part)), value = !lost && node.next.get(':');
        if (text) { node = text; return part; }
        if (value) { node = value; return ':value'; }
        const first = !lost;
        lost = true;
        return first && WORD.test(part) ? part : ':value';
      }).join('/');
    }
    // A tab is listed only when it differs from its page, and "*" holds what most pages share.
    const own = (table, pattern) => table?.[pattern] || table?.[parseRoute(pattern).path];
    return {
      digest:usage.digest, mask, excluded,
      page:path => !!find(path,'page'),
      action:path => find(path,'actions')?.actions || (find(path,'page') ? [] : null),
      linked:(pattern,actions) => !usage.links || !actions.length ||
        actions.some(i => usage.links['*']?.includes(i) || own(usage.links,pattern)?.includes(i)),
      thin:pattern => own(usage.thin,pattern) || [],
      control(key) {
        if (!known.has(key)) known.set(key,controls.has(fingerprint(key)) || patterns.some(pattern => pattern.test(key)));
        return known.get(key);
      },
      script(path) {
        if ((usage.outputs||[]).some(prefix => path.toLowerCase().startsWith(prefix.toLowerCase()))) return '';
        const key = segments(path).slice(-2).join('/').toLowerCase();
        // Servers add a fingerprint to a published file: site.k3x9c1a2bf.js
        const plain = key.replace(/\.[a-z0-9]{8,12}(?=\.m?js$)/,'');
        return [key,plain].some(name => scripts.has(fingerprint(name))) ? '' : maskKey(plain.replace('/',':')).replace(':','/');
      }
    };
  }

  function watchUsage(config, usage) {
    if (!usage || config.workspace === 'unknown' || !root.fetch) return null;
    const index = usageIndex(usage,config.routes,config.routeCase==='insensitive');
    const address = config.portal+'/api/v1/usage/'+['repo','worktree','product'].map(key=>encodeURIComponent(config.scope[key])).join('/');
    const memory = 'contexture-usage:'+config.scope.product+':'+index.digest;
    let told = new Set(), waiting = [], timer, idle, page = '', lastPath = null;
    const state = {ms:0,requests:0,controls:0,unnamed:0,missed:[]};
    const resting = 'contexture-usage:rest';
    try { told = new Set(JSON.parse(root.sessionStorage.getItem(memory))||[]); } catch {}
    const rests = () => { try { return Date.now()<Number(root.sessionStorage.getItem(resting)); } catch { return false; } };
    const keyOf = item => item.kind+' '+item.page+' '+item.shape;
    function send() {
      clearTimeout(timer);
      timer = 0;
      if (rests()) { waiting = []; return; }
      while (waiting.length) {
        const items = waiting.splice(0,40);
        let body = JSON.stringify({format:'contexture-usage/1',index:index.digest,items});
        while (body.length>8000) {
          waiting.unshift(items.pop());
          body = JSON.stringify({format:'contexture-usage/1',index:index.digest,items});
        }
        // text/plain needs no permission request. Contexture checks the origin itself.
        root.fetch(address,{method:'POST',mode:'no-cors',credentials:'omit',keepalive:true,headers:{'Content-Type':'text/plain'},body}).then(() => {
          try { root.sessionStorage.setItem(memory,JSON.stringify([...told].slice(-500))); } catch {}
        },() => {
          // Contexture is not running. Stay quiet for ten minutes, then report these again.
          items.forEach(item => told.delete(keyOf(item)));
          try { root.sessionStorage.setItem(resting,String(Date.now()+600000)); } catch {}
        });
      }
    }
    function report(kind, shape) {
      const item = {kind,page,shape}, key = keyOf(item);
      if (!shape || shape.length>300 || page.length>300 || index.excluded(shape)) return;
      if (kind!=='thin') state.missed.push(item);
      if (told.has(key)) return;
      told.add(key);
      waiting.push(item);
      timer ||= setTimeout(send,2000);
    }
    function visit(path) {
      if (path===lastPath) return;
      lastPath = path;
      const started = root.performance.now();
      state.missed = [];
      state.requests = 0;
      const match = matchRoute(config.routes,path,config.routeCase==='insensitive');
      const bare = path.split(/[?#]/)[0];
      const known = match.patterns.length>0 || index.page(bare);
      page = match.patterns[0] || index.mask(bare);
      // An address the server refused is not a page of the application.
      const answered = root.performance.getEntriesByType('navigation')[0]?.responseStatus || 200;
      if (!known && answered<400) report('page',page);
      else if (known && index.thin(page).length) report('thin',index.thin(page).join(','));
      state.ms = root.performance.now()-started;
      look();
    }
    function request(entry) {
      let url;
      try { url = new URL(entry.name); } catch { return; }
      if (url.origin!==root.location.origin || url.pathname.startsWith('/__contexture/') || entry.responseStatus>=400) return;
      if (['fetch','xmlhttprequest','beacon'].includes(entry.initiatorType)) {
        // Files are static output. Scripts are checked below.
        if (/\.(?!json$)[a-z0-9]{2,5}$/i.test(url.pathname)) return;
        state.requests++;
        const actions = index.action(url.pathname);
        if (!actions) report('action',index.mask(url.pathname));
        else if (page && !index.linked(page,actions)) report('link',index.mask(url.pathname));
      } else if (entry.initiatorType==='script') report('script',index.script(url.pathname));
    }
    // Idle time only, at most five milliseconds at once.
    const seen = new WeakSet();
    function look() {
      if (idle) return;
      const wait = root.requestIdleCallback ? fn => root.requestIdleCallback(fn,{timeout:5000}) : fn => setTimeout(fn,200);
      let list, at = 0;
      const slice = () => {
        const until = root.performance.now()+5;
        list ||= root.document.querySelectorAll('form,button,input:not([type=hidden]),select,textarea,dialog,a[role=button],[role=dialog],[role=tab],.modal');
        while (at<list.length && root.performance.now()<until) {
          const element = list[at++];
          if (seen.has(element)) continue;
          seen.add(element);
          const id = element.getAttribute('id'), name = element.getAttribute('name'), mark = element.getAttribute('data-ctx-placement');
          const keys = [mark&&'ctx:'+mark,id&&'#'+id,name&&'@'+name].filter(Boolean);
          state.controls++;
          if (!keys.length) { state.unnamed++; continue; }
          if (keys.some(key => LIBRARY.test(key))) continue;
          if (keys.some(key => index.control(key) || index.control(maskKey(key.slice(1)) && key[0]+maskKey(key.slice(1))))) continue;
          const shape = keys.map(key => { const text = maskKey(key.replace(/^(ctx:|[#@])/,'')); return text && key.match(/^(ctx:|[#@])/)[0]+text; }).find(Boolean);
          if (shape) report('control',shape);
        }
        idle = at<list.length ? (wait(slice),true) : false;
      };
      idle = true;
      wait(slice);
    }
    let observer;
    try {
      observer = new root.PerformanceObserver(list => list.getEntries().forEach(request));
    } catch {}
    const hidden = () => { if (root.document.visibilityState==='hidden' && waiting.length) send(); };
    root.document.addEventListener('visibilitychange',hidden);
    let again;
    return {
      state, visit, start:() => observer?.observe({type:'resource',buffered:true}),
      // New content, such as a dialog, is checked once things settle.
      changed() { again ||= setTimeout(() => { again = 0; look(); },1000); },
      stop() { observer?.disconnect(); clearTimeout(timer); clearTimeout(again); root.document.removeEventListener('visibilitychange',hidden); }
    };
  }

  // A route approves a set of placements. A DOM marker can only select from that set.
  function selection(config, origin, path, placement) {
    if (!config.origins.includes(origin)) return null;
    const match = matchRoute(config.routes, path, config.routeCase === 'insensitive');
    if (match.patterns.length !== 1) return null;
    const entries=match.entries.filter(entry => entry.placement === placement);
    if (placement && entries.length) {
      const screen=match.entries.find(entry=>entry.decisions?.length);
      const decisions=screen?.decisions.filter(d=>d.placements.includes(placement));
      if (decisions?.length) entries[0]={...entries[0],decisions};
    }
    return entries;
  }

  // A `data-ctx-record` marker selects one record related to this page: a
  // route entry, or a feature, rule or operation of the page's screens.
  function recordSelection(config, origin, path, id) {
    if (!config.origins.includes(origin)) return null;
    const match = matchRoute(config.routes, path, config.routeCase === 'insensitive');
    if (match.patterns.length !== 1) return null;
    const own = match.entries.find(entry => entry.id === id);
    const related = new Set();
    for (const entry of match.entries) {
      const record = config.records[entry.id];
      if (!record) continue;
      for (const list of [record.features, record.rules, record.operations]) for (const item of list) related.add(item);
    }
    for (const feature of [...related].filter(item => /^feature:/.test(item))) for (const rule of config.records[feature]?.rules || []) related.add(rule);
    const record = config.records[id];
    if (!own && !(record && related.has(id))) return [];
    const entry = own ? {...own, placement: ''} : normalizeEntry({id, kind: record.kind, title: record.title, note: record.note});
    const rules = record && ['screen','feature'].includes(record.kind) ? record.rules.filter(rule => config.records[rule]).map(rule => {
      const item = config.records[rule];
      return normalizeEntry({id: rule, kind: item.kind, title: item.title, note: item.note});
    }) : [];
    return [entry, ...rules];
  }

  let instance = null;

  function init(options) {
    if (instance) return instance;
    const doc = root.document, loc = root.location;
    if (!doc || !loc) throw new Error('Contexture blade: needs a browser document');
    if (!isLoopbackHost(loc.hostname)) return null;
    const config = normalizeConfig(options);
    if (!config.origins.includes(loc.origin)) return null;
    const host = doc.createElement('div');
    host.setAttribute('data-contexture-blade', 'local');
    const shadow = host.attachShadow({mode:'closed'});
    const sheet = new root.CSSStyleSheet();
    // Adopted sheets follow linked styles. Put defaults in a lower cascade
    // layer so ordinary rules in the host stylesheet win at equal specificity.
    sheet.replaceSync('@layer contexture-defaults {' + CSS + '}');
    shadow.adoptedStyleSheets = [sheet];
    if (scriptUrl && options.hostStyle) loadStyle(scriptUrl);
    function loadStyle(url) {
      const style = doc.createElement('link');
      style.rel = 'stylesheet';
      style.href = new URL('contexture.css',url).href;
      shadow.append(style);
    }

    function el(tag, className, text) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }
    function link(entry, text) {
      const a = el('a','',text);
      a.href = recordUrl(config,entry);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      return a;
    }
    function mark(symbolOnly = false) {
      if (!scriptUrl) return el('span','','C');
      const img = el('img');
      img.alt = '';
      img.src = new URL('contexture-inspect.svg',scriptUrl).href + (symbolOnly ? '#facet-tile' : '');
      return img;
    }
    function button(name, label) {
      const node = el('button',name);
      node.type = 'button';
      node.setAttribute('aria-label',label);
      return node;
    }
    // Keep the dock outside the transient popover, even on unmapped pages.
    const launcher = doc.createElement('div');
    const controls = launcher.attachShadow({mode:'closed'});
    controls.adoptedStyleSheets = [sheet];
    const dock = el('div','dock');
    const page = button('page','Open page context');
    const hoverLabel = el('label','hover-switch');
    const toggle = el('input');
    toggle.type = 'checkbox';
    toggle.setAttribute('role','switch');
    toggle.setAttribute('aria-label','Contexture hover');
    hoverLabel.append(toggle);
    if (/^\d+\.\d+(?:\.\d+)?$/.test(api.version)) hoverLabel.append(el('span','version',api.version));
    page.append(mark(true));
    dock.append(page,hoverLabel);
    controls.append(dock);

    const preference = 'ctx_' + config.scope.repo + '_' + config.scope.product + '=';
    let enabled = true, x = 1, y = 0, edge, anchor, gap, drag, dragged;
    try {
      const saved = doc.cookie.split('; ').find(c=>c.startsWith(preference))?.slice(preference.length);
      const floating = saved?.match(/^([01]),(0|1|0[.]\d+),(0|1|0[.]\d+)$/);
      const pinned = saved?.match(/^([01]),(left|right),(top|bottom),(\d{1,7})$/);
      if (floating) {
        enabled = floating[1] === '1';
        x = Number(floating[2]);
        y = Number(floating[3]);
      } else if (pinned) {
        enabled = pinned[1] === '1';
        edge = pinned[2];
        anchor = pinned[3];
        gap = Number(pinned[4]);
      }
    } catch {} // Storage may be disabled.
    function remember() {
      try {
        const position = edge ? [edge,anchor,gap] : [x,y];
        doc.cookie = preference + [Number(enabled),...position].join(',') + '; Path=/; Max-Age=31536000; SameSite=Lax';
      } catch {}
    }
    const container = doc.body || doc.documentElement;
    function visibleArea() {
      const layout = doc.compatMode === 'BackCompat' ? container : doc.documentElement;
      const view = root.visualViewport;
      return {left:view?.offsetLeft || 0, top:view?.offsetTop || 0,
        width:Math.min(layout.clientWidth,view?.width || Infinity),
        height:Math.min(layout.clientHeight,view?.height || Infinity)};
    }
    const fraction = n=>Math.round(Math.min(1,Math.max(0,n))*10000)/10000;
    function setEdge(side) {
      edge = side;
      if (edge) dock.dataset.edge = edge;
      else delete dock.dataset.edge;
      page.title = edge ? 'Open page context. Hints paused. Drag inward or press '+(edge==='left'?'Right':'Left')+' Arrow to show the switch.'
        : 'Open page context. Drag or use arrow keys to move. Move to either side to dock.';
    }
    setEdge(edge);
    function placeDock() {
      toggle.checked = enabled;
      hoverLabel.title = enabled ? 'Turn off Contexture hover' : 'Turn on Contexture hover';
      const view = visibleArea();
      const w = Math.max(0,view.width-dock.offsetWidth);
      const h = Math.max(0,view.height-dock.offsetHeight);
      // Clamp only the displayed gap. Restore the saved distance when there is room again.
      const left = edge ? (edge==='left' ? 0 : w) : Math.min(10,w/2)+x*Math.max(0,w-20);
      const top = edge ? (anchor==='top' ? Math.min(h,gap) : Math.max(0,h-gap)) : Math.min(10,h/2)+y*Math.max(0,h-20);
      dock.style.left = view.left+left+'px';
      dock.style.top = view.top+top+'px';
    }
    function moveDock(dx,dy) {
      const view = visibleArea();
      const box = page.getBoundingClientRect();
      // Keep the grab point stable while the pill changes size.
      const center = (drag ? drag.top-drag.offsetY : box.top+box.height/2)+dy-view.top;
      if (edge) {
        // Allow a little sideways motion while sliding along the edge.
        const inward = edge === 'left' ? dx : -dx;
        if (drag) drag.pull = Math.max(0,drag.pull+inward);
        if (drag ? drag.pull >= 16 : inward > 0) setEdge();
        else if (!dy) return; // Keep the saved gap even if a shorter viewport has clamped it.
        else dx = 0;
      }
      if (dx) {
        const width = Math.max(0,view.width-dock.offsetWidth);
        const travel = Math.max(1,width-20);
        const left = (drag ? drag.left-drag.offsetX : box.left)+dx-view.left;
        x = fraction((left-10)/travel);
        if ((dx < 0 && left <= 0) || (dx > 0 && left >= width)) {
          clear();
          setEdge(dx < 0 ? 'left' : 'right');
          if (drag) drag.pull = 0;
        }
      }
      const height = dock.offsetHeight;
      const travel = Math.max(0,view.height-height);
      const top = center-height/2;
      if (edge) {
        anchor = top <= travel/2 ? 'top' : 'bottom';
        gap = Math.max(0,Math.round(Math.min(top,travel-top)));
      } else y = fraction((top-10)/Math.max(1,travel-20));
      placeDock();
    }
    page.onpointerdown = e=>{
      if (!e.isPrimary || e.button !== 0) return;
      // A photo or link below the moving tab must not start a native browser drag.
      e.preventDefault();
      page.focus({preventScroll:true});
      dragged = false;
      const box = page.getBoundingClientRect();
      drag = {id:e.pointerId,left:e.clientX,top:e.clientY,pull:0,
        offsetX:e.clientX-box.left,offsetY:e.clientY-box.top-box.height/2};
      page.setPointerCapture(e.pointerId);
    };
    page.onpointermove = e=>{
      if (drag?.id !== e.pointerId) return;
      const dx=e.clientX-drag.left, dy=e.clientY-drag.top;
      if (!dragged && Math.hypot(dx,dy)<4) return;
      dragged=true;
      moveDock(dx,dy);
      drag.left=e.clientX;
      drag.top=e.clientY;
    };
    page.onlostpointercapture = e=>{
      if (drag?.id !== e.pointerId) return;
      drag=null;
      if (dragged) remember();
    };
    page.onkeydown = e=>{
      const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[e.key];
      if (!delta) return;
      e.preventDefault();
      moveDock(...delta);
      remember();
    };
    function setHover(value) {
      enabled = value;
      remember();
      reset();
      toggle.focus({preventScroll:true});
    }
    toggle.onchange = ()=>setHover(toggle.checked);
    page.onclick = e=>{
      if (!dragged || !e.detail) open(null);
    };
    const outline = el('div','ring');
    outline.hidden=true;
    outline.setAttribute('aria-hidden','true');
    const picker = button('mark picker','Inspect this component');
    const panel = el('aside');
    const header = el('header');
    const close = button('close','Close Contexture');
    const body = el('div','body');
    const footer = el('footer');
    panel.setAttribute('aria-label','Contexture');
    close.textContent = '×';
    picker.append(mark());
    header.append(mark(),'Contexture',el('span','','Inspector'),close);
    panel.append(header,body,footer);
    shadow.append(outline,picker,panel);
    panel.hidden = picker.hidden = true;

    function group(title) {
      const details = el('details');
      details.append(el('summary','',title));
      body.append(details);
      return details;
    }
    function changeRequest(entries) {
      // One option per record. The request names the record and the control it was chosen on.
      const seen = new Set();
      const editable = entries.filter(e=>!(e.navigation && e.placement) &&
        ['feature','business-rule','operation'].includes(e.kind) && !seen.has(e.id) && seen.add(e.id));
      if (!editable.length) return;
      const details = group('Request a change');
      const label = el('label','','What should change?');
      const select = el('select');
      for (const item of editable) {
        const option = el('option','',item.kind === 'business-rule' ? ruleTitle(ruleInfo(item)) : item.title || item.id);
        option.value = item.id;
        select.append(option);
      }
      label.append(select);
      const reason = el('label','','Expected behavior and why');
      const input = el('textarea');
      input.rows = 3;
      input.maxLength = 2000;
      reason.append(input);
      const copy = button('request','Copy change request');
      copy.textContent = 'Copy change request';
      const status = el('div','small','The form opens in the guide. Copy your text first to paste there or into Claude or Codex with /contexture change. Omit private data.');
      status.setAttribute('role','status');
      copy.onclick = async () => {
        if (!input.value.trim()) { input.focus(); return; }
        const chosen = editable.find(e=>e.id===select.value) || editable[0];
        const request = {type:'contexture.change.v1',scope:config.scope,id:chosen.id,
          placement:chosen.placement,request:input.value.trim()};
        try {
          await root.navigator.clipboard.writeText(JSON.stringify(request,null,2));
          status.textContent = 'Copied. Review with /contexture change. Nothing has been saved yet.';
        } catch {
          status.textContent = 'Clipboard unavailable. Open the product guide to propose your change.';
        }
      };
      // Keep host text and credentials out of portal URLs. Start the discussion in the authenticated guide.
      const chosenLink = link(editable[0],'Open request form ↗');
      chosenLink.className = 'feedback-link';
      const updateLink = () => {
        const chosen = editable.find(e => e.id === select.value) || editable[0];
        chosenLink.href = recordUrl(config,chosen) + '&feedback=1';
      };
      select.onchange = updateLink;
      updateLink();
      const actions = el('div','request-links');
      actions.append(chosenLink, copy);
      details.append(label,reason,actions,status);
    }
    function comparison(entries,node) {
      const rule=entries.find(e=>e.boundary)?.boundary;
      if(!rule || !node || !node.matches('input[type=number],input[inputmode=decimal]'))return null;
      return compare(rule,node.value,node.dataset.ctxActor);
    }
    let updateTrace;
    function renderPath(entries) {
      const entry=entries.find(e=>e.boundary);
      const rule=entry?.boundary;
      const trace=entries.flatMap(e=>e.trace);
      if(!rule&&!trace.length)return;
      const warning=el('section','boundary');
      warning.setAttribute('role','status');
      body.append(warning);
      const nav=el('div','tabs');
      const path=el('div');
      let selected='All steps';
      const tabs=['All steps','UI','API','Job'].map(name=>{
        const b=button('',name);
        b.textContent=name;
        b.onclick=()=>{selected=name;updateTrace()};
        nav.append(b);
        return b;
      });
      if(trace.length)body.append(nav,path);
      updateTrace=()=>{
        const result=comparison(entries,returnTo);
        warning.classList.toggle('warn',!!result?.mismatch);
        warning.replaceChildren(el('h2','',result?.mismatch?'Policy and implementation disagree':'Reconstructed path'));
        if(rule){
          const outcome=flag=>flag?rule.yes:rule.no;
          const limit=(rule.cents/100).toFixed(2);
          warning.append(el('p','','Approved '+rule.approved+' '+limit+(result?' · '+outcome(result.approved):'')),
            el('p','','Implementation '+rule.implemented+' '+limit+(result?' · '+outcome(result.implemented):'')));
          if(result && rule.paths && ['operation','feature'].includes(entry.kind)){
            const path=rule.paths[result.implemented?'yes':'no'];
            const destination=link(entry,'Inspect this path, uses, tests and source ↗');
            const params=new URLSearchParams({...config.scope,section:SECTIONS[entry.kind],id:entry.id,path});
            destination.href=config.portal+'/#atlas?'+params;
            warning.append(destination);
          }
          if(!result)warning.append(el('p','','No applicable local comparison for this role or input.'));
        }
        warning.append(el('div','','Static analysis only. Request runtime evidence to verify an actual delivery.'));
        tabs.forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===selected)));
        const list=el('ol');
        for(const row of trace){
          if(selected!=='All steps'&&row.layer!==selected)continue;
          if(result && row.branch!=='always' && row.branch!==(result.implemented?'yes':'no'))continue;
          const branch=!result&&row.branch!=='always'?' · '+row.branch:'';
          list.append(el('li','',row.layer+branch+' · '+row.step));
        }
        path.replaceChildren(list.childElementCount?list:el('p','gap','This part of the path is untraced.'));
      };
      updateTrace();
    }
    // Resolve static presentation labels only. Never take a record ID, test,
    // URL parameter or calculation from the rendered application.
    const marked = '[data-ctx-placement],[data-ctx-record]';
    let anchors, candidates, pageHint, templateHints;
    function indexAnchors() {
      anchors = new Map();
      const selectors = new Set([marked]);
      const match = matchRoute(config.routes,route(),config.routeCase === 'insensitive');
      const entries = match.patterns.length === 1 ? match.entries.filter(e=>!e.placement) : [];
      const screens = entries.filter(e=>e.kind === 'screen');
      pageHint = screens.length ? [{...screens[0],hint:'page'},...entries.filter(e=>e!==screens[0])] : null;
      templateHints = screens.length === 1 ? config.records[screens[0].id]?.hints : null;
      if (match.patterns.length === 1) for (const entry of match.entries) {
        if (!entry.anchor) continue;
        const [kind,value] = entry.anchor.split(/:(.*)/);
        const [attribute,literal]=value.split('=');
        const selector = {id:'#'+value, class:'.'+value, data:'[data-'+attribute+(literal?'="'+literal+'"':'')+']',
          caption:'article', term:'dl > div', heading:'h1,h2,h3,h4', cell:'td[data-label]', action:'button,a'}[kind];
        selectors.add(selector);
        const prior = anchors.get(entry.anchor);
        if (prior && prior.key !== entry.placement) prior.key = null;
        else if (!prior) anchors.set(entry.anchor,{selector,kind,value,key:entry.placement});
      }
      candidates = [...selectors].join(',');
    }
    function bound(node) {
      if (node.matches(marked)) {
        if (node.dataset.ctxPlacement) return records(node.dataset.ctxPlacement) || [];
        const id = node.dataset.ctxRecord;
        return id ? recordSelection(config,loc.origin,route(),id) || [] : [];
      }
      let key;
      for (const binding of anchors.values()) {
        if (!node.matches(binding.selector)) continue;
        const {kind,value} = binding;
        if (kind==='caption' && ![...node.children].some(child=>child.matches('span') && child.textContent.trim()===value)) continue;
        if (kind==='term' && node.querySelector(':scope > dt')?.textContent.trim()!==value) continue;
        if (kind==='cell' && node.dataset.label!==value) continue;
        if (kind==='heading' && node.textContent.trim().split(' · ')[0]!==value) continue;
        if (kind==='action' && node.textContent.trim()!==value) continue;
        if (!binding.key || (key && key!==binding.key)) return [];
        key = binding.key;
      }
      if (key) return records(key);
      if (node.matches('a[href]') && config.routeSource==='path' && !node.hasAttribute('download')) {
        let url;
        try { url = new URL(node.href,loc.href); } catch { return; }
        if (url.origin!==loc.origin || url.hash || url.search) return;
        const pageRecords = selection(config,loc.origin,url.pathname,'') || [];
        const destination = pageRecords.filter(e=>e.navigation);
        if (destination.length===1) return [{...destination[0],placement:'navigation',decisions:[]},
          ...pageRecords.filter(e=>e.kind==='business-rule' && !e.navigation)];
      }
    }
    // A template citation is evidence about the view, not proof that an
    // individual control implements the rule. Use only the current screen.
    const semantic = 'button,input:not([type=hidden]),select,textarea,summary,form,fieldset,section,article,table,'+
      'h1,h2,h3,h4,dl>div,[role=button],[role=tab],[role=tabpanel],[role=region],[role=status],[role=grid],.card,[data-component]';
    function templateRules(node) {
      const keys = [];
      if (node.id) keys.push('#'+node.id);
      if (node.hasAttribute('name')) keys.push('@'+node.getAttribute('name'));
      for (const attr of node.getAttributeNames()) if (attr.startsWith('data-')) keys.push('['+attr+']');
      let rules;
      for (const key of keys) {
        const ids = templateHints.get(fingerprint(node.localName+key));
        if (!ids) continue;
        if (rules && rules.join()!==ids.join()) return [];
        rules = ids;
      }
      return rules;
    }
    function contextFor(node) {
      const explicit = bound(node);
      if (explicit || !pageHint) return explicit;
      // Keep the outline on the control even when its enclosing partial is
      // the nearest source of evidence. Conflicting keys stop the search.
      if (templateHints?.size) for (let part=node; part; part=part.parentElement) {
        const ids = templateRules(part);
        if (!ids) continue;
        const rules = ids.filter(id=>config.records[id]?.kind==='business-rule').map(id=>normalizeEntry(recordEntry(id)));
        if (!rules.length) break;
        return [{...normalizeEntry(recordEntry(pageHint[0].id)),hint:'template'},...rules];
      }
      return pageHint;
    }
    function nearest(element) {
      // A reviewed container still owns its nested, unmarked controls.
      let fallback;
      for (let node=element; node?.matches; node=node.parentElement) {
        if ((node.matches(candidates) || node.matches('a[href]')) && bound(node)) return node;
        if (!fallback && pageHint && (node.matches(semantic) ||
          (node.matches('a[href]') && !node.closest('nav,[role=navigation]')) ||
          (templateHints?.size && templateRules(node)))) fallback=node;
      }
      if (!fallback?.closest('[inert],[aria-hidden=true],[hidden]')) return fallback;
    }
    // Flags, Rule ID and tests come from the published record, text from the entry.
    function recordEntry(id) {
      const record = config.records[id];
      return {id, kind:record.kind, section:record.section, title:record.title, note:record.note, path:''};
    }
    function ruleInfo(rule) {
      const record = config.records[rule.id] || {};
      return {...rule, rule:record.rule || '', flag:record.flag || '', detail:record.detail || '',
        title:rule.title || record.title || '', note:rule.note || record.note || ''};
    }
    // Titles never repeat the rule's code. The Rule ID shows beside it instead.
    function ruleTitle(rule) {
      const title = rule.title || rule.rule || rule.id;
      const code = rule.rule && title.toUpperCase().startsWith(rule.rule.toUpperCase()) ? rule.rule.length :
        (title.match(/^[A-Z][A-Z0-9]*(?:[-_][A-Z0-9]+)+(?=\s*[—–:-]\s)/)?.[0].length || 0);
      return title.slice(code).replace(/^\s*[—–:-]\s*/,'') || title;
    }
    const flagOrder = {differs:0, drift:1, '':2};
    function sortRules(items) {
      return items.map((item,index)=>({item,index}))
        .sort((a,b)=>flagOrder[a.item.rule.flag]-flagOrder[b.item.rule.flag] || a.index-b.index).map(x=>x.item);
    }
    function shortList(labels) {
      return labels.slice(0,3).join(', ') + (labels.length > 3 ? ' +' + (labels.length-3) + ' more' : '');
    }
    function ruleArticle(rule, labels=[]) {
      const article = el('article');
      if (rule.flag) article.append(el('div','badge',rule.flag === 'differs' ? 'Product and rule disagree' : 'Wording has changed'));
      const heading = el('h2','',ruleTitle(rule));
      if (rule.rule) heading.append(el('span','rid',rule.rule));
      article.append(heading);
      if (rule.note) article.append(el('p','',rule.note));
      if (rule.flag === 'differs' && rule.detail) {
        const differs = el('details','differs');
        differs.append(el('summary','','Where the product differs'),el('p','gap',rule.detail));
        article.append(differs);
      }
      if (labels.length) article.append(el('p','small','Applies to '+shortList(labels)));
      article.append(link(rule,'Review rule in product guide ↗'));
      return article;
    }
    // Search only the approved text already in this drawer. No host DOM, context API or storage.
    function filterRules(group) {
      const entries = [...group.querySelectorAll(':scope > article')];
      if (entries.length < 7) return;
      const wrapper = el('div','rule-filter');
      const field = el('input');
      field.type = 'search';
      field.placeholder = 'Find a rule by ID or wording';
      field.setAttribute('aria-label',field.placeholder);
      const count = el('small','small');
      count.setAttribute('role','status');
      field.oninput = () => {
        const terms = field.value.trim().toLowerCase().split(/\s+/);
        let visible = 0;
        for (const article of entries) {
          const text = article.textContent.toLowerCase();
          article.hidden = !terms.every(term => text.includes(term));
          if (!article.hidden) visible++;
        }
        count.textContent = field.value.trim() ? visible + ' of ' + entries.length + ' rules' : '';
      };
      wrapper.append(field,count);
      group.insertBefore(wrapper,entries[0]);
    }
    // A page lists each rule once: its own rules first, then the rest of each feature.
    function businessRules(entries,components=[],scope=null) {
      const rules = new Map();
      function add(rule,label) {
        if (!rules.has(rule.id)) rules.set(rule.id,{rule:ruleInfo(rule),labels:new Set()});
        if (label) rules.get(rule.id).labels.add(label);
      }
      for (const entry of entries) if (entry.kind === 'business-rule') add(entry);
      for (const {records,label} of components) for (const rule of records) if (rule.kind === 'business-rule') add(rule,label);
      if (scope) for (const id of scope.rules) if (config.records[id]) add(recordEntry(id));
      const items = entries.flatMap(e=>e.decisions);
      const stages = new Map(), ids = new Set(rules.keys());
      for (const item of items) {
        ids.add('business-rule:'+item.rule.toLowerCase());
        if (!stages.has(item.stage)) stages.set(item.stage,[]);
        stages.get(item.stage).push(item);
      }
      // One group per linked feature, each rule shown once. A page with no rules
      // of its own opens its most related feature instead of leading with none.
      const shown = new Set(ids), groups = [];
      for (const id of scope?.features || []) {
        const feature = config.records[id];
        const rest = (feature?.rules || []).filter(rule=>!shown.has(rule) && config.records[rule]);
        rest.forEach(rule=>shown.add(rule));
        if (rest.length) groups.push({feature,id,rest});
      }
      if (scope) body.append(el('div','label','Business rules'));
      const decisions = scope && !ids.size && groups.length ? null : group((scope ? 'On this page · ' : 'Business rules · ')+ids.size);
      if (decisions) decisions.open = true;
      if (decisions && !ids.size) decisions.append(el('p','small',scope ? 'No rules are recorded for this page yet.' : 'No reviewed rules mapped here.'));
      if (items.length) decisions.append(el('p','small',items.length===1?'1 decision':items.length+' decisions'));
      const linked=new Set();
      for (const [stage,rows] of stages) {
        const section=el('details');
        section.open=stages.size===1;
        section.append(el('summary','',stage+' · '+rows.length));
        for (const row of rows) {
          const article=el('article');
          article.append(el('div','label',row.category+' · '+row.rule),el('h2','',row.title),el('p','',row.note));
          const id='business-rule:'+row.rule.toLowerCase();
          if (rules.has(id) && !linked.has(id)) {
            article.append(link(rules.get(id).rule,'Review rule in product guide ↗'));
            linked.add(id);
          }
          section.append(article);
        }
        decisions.append(section);
      }
      for (const {rule,labels} of sortRules([...rules.values()])) {
        if (!linked.has(rule.id)) decisions.append(ruleArticle(rule,[...labels]));
      }
      if (decisions) filterRules(decisions);
      groups.forEach(({feature,id,rest},index)=>{
        const more = group('Also applies: '+(feature.title || id)+' · '+rest.length);
        more.open = !decisions && index === 0;
        for (const {rule} of sortRules(rest.map(rule=>({rule:ruleInfo(recordEntry(rule))})))) more.append(ruleArticle(rule));
        filterRules(more);
      });
      if (!decisions) body.append(el('p','small','No rules are tied to this page itself yet.'));
      return ids;
    }
    function featureTodos(entries) {
      const items = new Map();
      for (const entry of entries) {
        if (entry.navigation && entry.placement) continue;
        for (const todo of entry.todos || []) items.set(todo.id,todo);
      }
      if (!items.size) return;
      const details = group('To-dos · '+items.size);
      details.open = true;
      for (const {id,title} of items.values()) {
        const item = el('article');
        item.append(link({id,section:'work'},title+' ↗'));
        details.append(item);
      }
    }
    // The page's screens name its own rules and features in the published records.
    function pageScope(entries) {
      const screens = entries.filter(e=>e.kind === 'screen' && !e.placement);
      const rules = new Set(), features = new Set();
      for (const screen of screens) {
        const record = config.records[screen.id];
        for (const id of record?.rules || []) rules.add(id);
        for (const id of record?.features || []) features.add(id);
      }
      for (const entry of entries) if (entry.kind === 'feature' && !entry.placement) features.add(entry.id);
      // A feature named like this tab (Air Testing: Air Test Imports) goes ahead of the broad owner.
      const stems = text => String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length > 2).map(w=>w.slice(0,4));
      const tab = new Set([...screens.flatMap(s=>stems(s.title)),...stems([...new URLSearchParams(loc.search).values()].join(' '))]);
      const score = id => stems((config.records[id]?.title || '')+' '+id.slice(8)).filter(w=>tab.has(w)).length;
      const ordered = [...features].map((id,index)=>({id,index,score:score(id)}))
        .sort((a,b)=>b.score-a.score || a.index-b.index).map(x=>x.id);
      return {screens, rules:[...rules], features:ordered};
    }
    function pageFeatures(scope, entries) {
      const named = scope.features.map(id=>config.records[id] || entries.find(e=>e.id === id)).filter(Boolean);
      if (named.length) {
        const line = el('p','feature',named.length === 1 ? 'Feature: ' : 'Features: ');
        named.forEach((feature,index)=>{
          if (index) line.append(', ');
          line.append(link(feature,feature.title || feature.id));
          if (feature.undocumented) line.append(' (not documented yet)');
        });
        body.append(line);
      }
      const others = scope.screens.slice(1).map(s=>s.title || s.id);
      if (others.length) body.append(el('p','small','Also part of this page: '+shortList(others)));
    }
    function pageContents(entries, scope) {
      const components = new Map();
      const list = el('section');
      for (const node of doc.querySelectorAll(candidates)) {
        const records = bound(node);
        const entry = records?.[0];
        const key = entry?.placement || (node.dataset?.ctxRecord && entry?.id);
        if (!key || entry.navigation || components.has(key) || !node.getClientRects().length ||
            node.closest('[inert],[aria-hidden=true]') || root.getComputedStyle(node).visibility!=='visible') continue;
        const label = entry.title || key;
        components.set(key,{records,label});
        const item = button('component',label);
        item.textContent = label;
        item.onclick = ()=>open(node);
        list.append(item);
      }
      businessRules(entries,components.values(),scope);
      featureTodos([...entries,...Array.from(components.values()).flatMap(c=>c.records)]);
      if (components.size) {
        body.append(el('h2','','Controls with context'),list);
      } else if (!pageHint) body.append(el('p','small','No visible controls have context here yet.'));
      if (pageHint) body.append(el('p','small','Hover or focus a control to inspect its view or page. Press Alt+Shift+C to open it.'));
      return [...components.values()];
    }
    function setFooter(entry) {
      footer.replaceChildren(entry ? link(entry,'Open in product guide ↗') : link(null,'Open product guide ↗'));
      if (entry) {
        const feedback = link(entry,'New request ↗');
        feedback.href = recordUrl(config,entry) + '&feedback=1';
        feedback.className = 'feedback-link';
        footer.prepend(feedback);
      }
      if (config.workspace === 'unknown')
        footer.append(el('p','small','The product guide does not know this checkout yet, so its links may open an empty workspace. Open this checkout in Contexture first.'));
    }
    function howToAdd() {
      body.append(el('p','small','To add it, ask Claude or Codex to run Document product for this page, then rebuild the development map.'));
    }
    // The documented page whose route shares the longest literal start with this
    // address. A start that most pages share, such as /:tenant/Admin, proves nothing.
    function nearestPage() {
      const parts = segments(route()), ignore = config.routeCase === 'insensitive';
      let best = null;
      const scores = [];
      for (const [pattern,list] of Object.entries(config.routes)) {
        const entry = list.find(e=>!e.placement && e.kind === 'screen') || list.find(e=>!e.placement && e.kind === 'feature');
        if (!entry) continue;
        const {want,conditions} = parseRoute(pattern);
        let score = 0;
        for (let i = 0; i < Math.min(want.length,parts.length); i++) {
          if (want[i].charAt(0) === ':') continue;
          if (want[i] === parts[i] || (ignore && want[i].toLowerCase() === parts[i].toLowerCase())) score++;
          else break;
        }
        scores.push(score);
        const rank = [score,-Math.abs(want.length-parts.length),-conditions.length];
        const index = best ? rank.findIndex((v,i)=>v!==best.rank[i]) : 0;
        if (score && (!best || (index >= 0 && rank[index] > best.rank[index]))) best = {rank,entry};
      }
      scores.sort((a,b)=>a-b);
      if (!best || (scores.length >= 3 && best.rank[0] <= scores[Math.floor(scores.length/2)])) return null;
      const feature = best.entry.kind === 'feature' ? null : config.records[config.records[best.entry.id]?.features[0]];
      return {entry:best.entry, feature};
    }
    function renderUnmapped(match) {
      body.replaceChildren();
      updateTrace = null;
      body.append(el('div','label','This page'));
      if (match.ambiguous) {
        body.append(el('h1','','Mapping conflict'),
          el('p','gap','These routes match this address equally well: '+match.patterns.join(' and ')+
            '. Make one of them more specific in the page records or inspector.json, then rebuild the development map.'));
      } else {
        body.append(el('h1','','This page is not documented yet'));
        const near = nearestPage();
        if (near) {
          const line = el('p','','Nearest documented page: ');
          line.append(link(near.entry,(near.entry.title || near.entry.id)+' ↗'));
          if (near.feature) line.append(' · Feature: ',link(near.feature,(near.feature.title || near.feature.id)+' ↗'));
          body.append(line);
        }
        howToAdd();
      }
      setFooter(null);
    }
    function render(entries, page) {
      body.replaceChildren();
      updateTrace = null;
      const first = entries.find(e=>e.kind==='screen') || entries.find(e=>e.kind==='feature') || entries[0];
      const hint = first?.hint;
      if (!first) {
        body.append(el('div','label','This page'),el('h1','','This page is not documented yet'));
        howToAdd();
      } else {
        body.append(el('div','label',page ? 'This page' : hint==='template' ? 'View or partial' : hint==='page' ? 'Page context' : first.navigation ? 'Navigation' : 'Selected component'),
          el('h1','',first.title || first.id));
        if (hint) body.append(el('p','small',hint==='template' ?
          'This template cites the rules below. Individual controls may use only some of them.' :
          'No separate rule is linked to this control. These rules describe the page and its features.'));
        if (first.note && first.kind !== 'business-rule') body.append(el('p','',first.note));
        if (page && first.kind === 'screen' && (!first.note || config.records[first.id]?.undocumented))
          body.append(el('p','small','No page description yet'));
      }
      const scope = page || hint==='page' ? pageScope(entries) : null;
      if (scope) pageFeatures(scope,entries);
      const calculations = entries.flatMap(e=>e.calculations);
      if (calculations.length) {
        const section = el('section','boundary');
        section.append(el('h2','','How this is calculated'));
        for (const item of calculations)
          section.append(el('strong','',item.label),el('p','',item.explanation));
        body.append(section);
      }
      const components = page ? pageContents(entries,scope) : [];
      renderPath(entries);
      if (!page) {
        businessRules(entries,[],scope);
        featureTodos(entries);
      }
      changeRequest(scope ? [...entries,...components.flatMap(c=>c.records),...scope.rules.filter(id=>config.records[id]).map(recordEntry)] : entries);
      const seen = new Set([first?.id]);
      const features = entries.filter(e=>e.kind!=='business-rule' && e.kind!=='agent-rule' && !seen.has(e.id) && seen.add(e.id));
      if (features.length) {
        const more = group('Related features and operations');
        for (const entry of features) {
          const article = el('article');
          article.append(link(entry,(entry.title || entry.id)+' ↗'),el('p','',entry.note));
          more.append(article);
        }
      }
      const usages = [...new Set(entries.flatMap(e=>e.usages))];
      if (usages.length) {
        const shared = group('Also used in · '+usages.length);
        for (const usage of usages) shared.append(el('p','',usage));
      }
      // A page counts its controls' written checks and the tests that cite its rules.
      const tests = [...new Set([...entries,...components.flatMap(c=>c.records)])].flatMap(e=>e.coverage);
      const ruleIds = new Set([...entries,...components.flatMap(c=>c.records)].filter(e=>e.kind==='business-rule').map(e=>e.id));
      for (const id of scope?.rules || []) ruleIds.add(id);
      const cited = [...ruleIds].map(id=>config.records[id]).filter(Boolean);
      const citedCount = cited.reduce((n,r)=>n+r.testCount,0);
      const citedNames = [...new Set(cited.flatMap(r=>r.tests))];
      const coverage = group('Test coverage');
      const summary=coverage.querySelector('summary');
      const updatePath=updateTrace;
      updateTrace=()=>{
        updatePath?.();
        const result=comparison(entries,returnTo);
        const applicable=tests.filter(t=>t.branch==='always'||result&&t.branch===(result.implemented?'yes':'no'));
        summary.textContent='Test coverage · '+(applicable.length+citedCount)+' written';
        coverage.replaceChildren(summary);
        for (const level of ['Unit','Integration','UI']) {
          const rows = applicable.filter(test=>test.level===level);
          coverage.append(el('h2','',level+' · '+(rows.length || 'No evidence supplied')));
          for (const row of rows) coverage.append(el('p','',row.assertion),el('p','small',row.result));
        }
        if (citedCount) {
          coverage.append(el('h2','','Tests that cite these rules · '+citedCount));
          for (const name of citedNames.slice(0,20)) coverage.append(el('p','small',name));
          if (citedNames.length > 20) coverage.append(el('p','small','+'+(citedNames.length-20)+' more in the product guide'));
        }
        for (const entry of entries) if (entry.gap) coverage.append(el('p','gap',entry.gap));
      };
      updateTrace();
      for (const entry of entries) if (entry.steps.length) {
        const flow = group('Reconstructed code path · '+(entry.title || entry.id));
        const list = el('ol');
        for (const step of entry.steps) list.append(el('li','',step));
        flow.append(list);
      }
      const sources = group('Code, diagrams and agent rules');
      sources.append(el('p','small','Private evidence and editing open in the product guide.'));
      const linkedSources = new Set();
      for (const entry of entries) {
        if (linkedSources.has(entry.id)) continue;
        linkedSources.add(entry.id);
        const p = el('p');
        p.append(link(entry,(entry.title || entry.id)+' ↗'));
        sources.append(p);
      }
      if (page) {
        const timing = root.performance;
        const nav = timing?.getEntriesByType('navigation')[0];
        const requests = (timing?.getEntriesByType('resource') || []).filter(item =>
          ['fetch','xmlhttprequest'].includes(item.initiatorType) && new URL(item.name,loc.href).origin===loc.origin);
        const metrics = group('Local visit diagnostics');
        if (nav) metrics.append(el('p','small','Document load · '+Math.round(nav.duration)+' ms'));
        for (const item of requests.slice(-20)) metrics.append(el('p','small',item.initiatorType+
          ' · '+Math.round(item.duration)+' ms'+(item.responseStatus?' · HTTP '+item.responseStatus:'')));
        metrics.append(el('p','small','Browser timings for this document. No server trace attached.'));
        if (usage) {
          const {requests:calls,controls:count,unnamed,missed} = usage.state;
          const covered = group('Coverage of this visit');
          covered.append(el('p','small',calls+' server requests and '+count+' controls checked.'+(unnamed?' '+unnamed+' controls have no stable name to check.':'')));
          covered.append(el('p',missed.length?'gap':'small',missed.length?missed.length+' not profiled yet. Contexture has been told:':'Everything seen here is accounted for.'));
          const words = {page:'Page',action:'Server action',link:'Not linked to this page',control:'Control',script:'Script'};
          for (const item of missed.slice(0,20)) covered.append(el('p','small',words[item.kind]+' · '+item.shape));
        }
      }
      setFooter(first);
      if(!page && first && !first.navigation){
        const report=link(first,'Report & investigate ↗');
        report.className='request';
        report.href=reportUrl(config,first);
        footer.prepend(report);
      }
    }

    let target, current, returnTo, timer;
    // Only an explicitly opened drawer enters the top layer. A hover hint
    // must share its target's ancestor stacking contexts as well as its z-index.
    host.setAttribute('popover','manual');
    function lower() {
      if (host.isConnected && host.showPopover && host.matches(':popover-open')) host.hidePopover();
      if (!host.hasAttribute('popover')) host.setAttribute('popover','manual');
      host.style.removeProperty('z-index');
      if (container.lastElementChild !== host) container.append(host);
    }
    function toggled(event) {
      if (event.target === host) event.stopImmediatePropagation();
    }
    // Stay out of the app's form and list markup when an ancestor already
    // provides the same layer. Never cross a dialog, popover or isolated stack.
    const inTopLayer = node => node.matches('dialog[open]') || (node.showPopover && node.matches(':popover-open'));
    function placeHint(node) {
      if (node===container || node===doc.documentElement) return;
      if (inTopLayer(node)) {
        if (host.parentElement!==node) node.append(host);
        host.style.zIndex = root.getComputedStyle(node).zIndex;
        return;
      }
      let branch=node;
      for (let part=node.parentElement; part && part!==container; part=part.parentElement) {
        const style = root.getComputedStyle(part);
        if (inTopLayer(part) ||
            style.zIndex!=='auto' || ['fixed','sticky'].includes(style.position) ||
            style.isolation==='isolate' || Number(style.opacity)<1 || style.mixBlendMode!=='normal' ||
            /paint|layout|strict|content/.test(style.contain) || style.willChange!=='auto' ||
            ['transform','translate','scale','rotate','filter','backdropFilter','perspective','clipPath','maskImage']
              .some(key=>style[key] && style[key]!=='none')) break;
        branch=part;
      }
      // At equal z-index a later sibling (such as a backdrop) must still win.
      if (branch.nextElementSibling !== host) branch.after(host);
      const style = root.getComputedStyle(node);
      // Static boxes ignore z-index unless they are grid or flex items.
      const z = style.position==='static' && !/grid|flex/.test(root.getComputedStyle(node.parentElement).display)
        ? 'auto' : style.zIndex;
      if (host.style.zIndex !== z) host.style.zIndex = z;
    }
    const layerWatch = new root.MutationObserver(()=>{if (target) position()});
    const resize = root.ResizeObserver && new root.ResizeObserver(()=>{if(target)position()});
    // The query is part of the route, so each tab of a page can have its own overview.
    const route = () => config.routeSource === 'hash' ? '/' + loc.hash.replace(/^#\/?/,'') : loc.pathname + loc.search;
    const records = key => selection(config,loc.origin,route(),key);
    const usage = watchUsage(config,options.usage);
    function clear() {
      clearTimeout(timer);
      resize?.disconnect();
      layerWatch.disconnect();
      target = null;
      picker.hidden = outline.hidden = true;
      if (panel.hidden) lower();
    }
    function reset() {
      clear();
      current = route();
      indexAnchors();
      panel.hidden = true;
      lower();
      body.replaceChildren();
      returnTo = null;
      updateTrace = null;
      dock.hidden = false;
      placeDock();
    }
    function position() {
      if (edge || !enabled) return clear();
      if (!target?.isConnected || current !== route()) return reset();
      host.removeAttribute('popover');
      placeHint(target);
      const rect = target.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= root.innerHeight || rect.right <= 0 ||
          rect.left >= root.innerWidth || !rect.width || !rect.height) return clear();
      // Anchor inside the upper right. Float outside compact controls so the
      // original click target remains usable, even at the viewport edge.
      const compact = rect.height < 64 || rect.width < 64 || target.matches('button,a,input,select,textarea,[role=button]');
      let top = rect.top + 5, left = rect.right - 37;
      if (target.closest('nav,[role=navigation]') && rect.right+32<=root.innerWidth && rect.height>=32) {
        // Keep a vertical menu's picker beside its row, clear of adjacent links.
        left = rect.right;
        top = rect.top + (rect.height-32)/2;
      } else if (compact) {
        left = rect.right - 32;
        top = rect.top >= 32 ? rect.top - 32 : rect.bottom;
        if (top + 32 > root.innerHeight) {
          top = rect.top;
          left = rect.right + 32 <= root.innerWidth ? rect.right : rect.left - 32;
        }
      }
      left = Math.max(0,Math.min(root.innerWidth-32,left));
      top = Math.max(0,Math.min(root.innerHeight-32,top));
      // The page icon and switch must remain reachable above any component.
      const control = dock.getBoundingClientRect();
      if (left < control.right && left+32 > control.left && top < control.bottom && top+32 > control.top) {
        if (control.left >= 36) left = control.left-36;
        else if (control.right+36 <= root.innerWidth) left = control.right+4;
        else if (control.top >= 36) top = control.top-36;
        else if (control.bottom+36 <= root.innerHeight) top = control.bottom+4;
        else return clear();
      }
      // A transform on a sheet or container makes fixed coordinates local.
      // The one-pixel host measures that origin and scale in viewport pixels.
      const frame = host.getBoundingClientRect();
      if (!frame.width || !frame.height) return clear();
      picker.style.left = (left-frame.left)/frame.width+'px';
      picker.style.top = (top-frame.top)/frame.height+'px';
      picker.style.transformOrigin = 'top left';
      picker.style.scale = (1/frame.width)+' '+(1/frame.height);
      Object.assign(outline.style,{top:(rect.top-frame.top)/frame.height+'px',left:(rect.left-frame.left)/frame.width+'px',
        width:rect.width/frame.width+'px',height:rect.height/frame.height+'px'});
      outline.hidden=false;
      const entries=contextFor(target);
      if (!entries?.length) return clear();
      const warn=!!(entries && comparison(entries,target)?.mismatch);
      picker.classList.toggle('warn',warn);
      picker.title=warn?'Policy and implementation disagree':entries[0].hint==='template'?'Inspect template rules':
        entries[0].hint==='page'?'Inspect page context':'Inspect this component';
      if(warn)picker.textContent='!';
      else if(!picker.firstElementChild)picker.replaceChildren(mark());
      picker.hidden = false;
    }
    function locate(event) {
      if (current !== route()) reset();
      if (edge || !enabled || event.target === host || !panel.hidden) return;
      if (event.target === launcher) return clear();
      const node = nearest(event.target);
      if (!node) {
        if (target) { clearTimeout(timer); timer = setTimeout(clear,250); }
        return;
      }
      const entries = contextFor(node);
      if (!entries?.length) return clear();
      clearTimeout(timer);
      if (target !== node) {
        resize?.disconnect();
        resize?.observe(node);
        layerWatch.disconnect();
        for (let part=node; part; part=part.parentElement)
          layerWatch.observe(part,{attributeFilter:['style','class','hidden','open']});
        target = node;
      }
      picker.setAttribute('aria-label','Inspect '+(entries[0].title || entries[0].placement));
      position();
    }
    function open(node) {
      if (current !== route() || (node && !node.isConnected)) return reset();
      const entries = node ? contextFor(node) : records('');
      if (node && !entries?.length) return;
      returnTo = node || page;
      clear();
      dock.hidden = true;
      show(node,entries);
      panel.hidden = false;
      // A native modal makes everything outside its subtree inert.
      const dialog = node?.closest('dialog[open]');
      if (dialog) dialog.append(host);
      host.showPopover?.();
      // A hidden panel has no scroll box. Reset once the popover is visible.
      body.scrollTop = 0;
      close.focus({preventScroll:true});
    }
    function show(node,entries) {
      if (node) return render(entries,false);
      const match = matchRoute(config.routes,route(),config.routeCase === 'insensitive');
      if (match.patterns.length !== 1) renderUnmapped(match);
      else render(entries || [],true);
    }
    // Tabs and client routing change the address without a page load. An open
    // page view follows the new address. A component view closes.
    function routeChanged() {
      usage?.visit(route());
      if (current === route()) return;
      if (panel.hidden || returnTo !== page) return reset();
      current = route();
      clear();
      indexAnchors();
      show(null,records(''));
      body.scrollTop = 0;
    }
    function dismiss() {
      const previous = returnTo;
      reset();
      previous?.focus({preventScroll:true});
    }
    function keydown(event) {
      if (event.key === 'Escape' && !panel.hidden) {
        // Closing the drawer must leave the underlying native dialog open.
        event.preventDefault();
        dismiss();
      }
      else if (!edge && enabled && event.altKey && event.shiftKey && event.code === 'KeyC' && panel.hidden) {
        const node=event.target===host?target:nearest(doc.activeElement);
        if (node && !contextFor(node)?.length) return;
        event.preventDefault();
        open(node);
      }
    }
    function moved() {
      if (current !== route() || (returnTo && !returnTo.isConnected)) reset();
      else if (target) position();
    }
    picker.onclick = event => {
      event.stopPropagation();
      open(target);
    };
    picker.onpointerenter = () => clearTimeout(timer);
    picker.onpointerleave = () => { timer = setTimeout(clear,250); };
    close.onclick = dismiss;
    function refreshLocal(event){
      if(event.target===returnTo)updateTrace?.();
      else if(event.target===target)position();
    }
    const observer = new root.MutationObserver(changes => {
      if ((target && !target.isConnected) || (returnTo && !returnTo.isConnected) ||
        changes.some(change => change.type === 'attributes' && change.attributeName!=='data-ctx-actor' && [returnTo,target].includes(change.target))) reset();
      else for(const c of changes)if(c.attributeName==='data-ctx-actor')refreshLocal(c);
      if (usage && changes.some(change => change.addedNodes?.length)) usage.changed();
    });
    observer.observe(doc.documentElement,{childList:true,subtree:true,attributeFilter:['data-ctx-placement','data-ctx-record','data-ctx-actor']});
    const listeners = [
      [doc,'pointerover',locate],[doc,'pointerdown',locate],[doc,'focusin',locate],[doc,'keydown',keydown],[doc,'input',refreshLocal],[root,'toggle',toggled],[root,'beforetoggle',toggled],
      [root,'scroll',moved],[root,'resize',moved],[root,'resize',placeDock],[root,'popstate',routeChanged],
      [root,'hashchange',routeChanged],[root,'contexture:navigate',routeChanged]
    ];
    if (root.visualViewport) listeners.push([root.visualViewport,'resize',placeDock],[root.visualViewport,'scroll',placeDock]);
    if (root.navigation) listeners.push([root.navigation,'currententrychange',routeChanged]);
    for (const [object,event,fn] of listeners) object.addEventListener(event,fn,true);
    // pushState and replaceState fire no event. Follow them, and restore them on teardown.
    const wrapped = [];
    for (const name of ['pushState','replaceState']) {
      const original = root.history?.[name];
      if (typeof original !== 'function') continue;
      const wrapper = function () {
        const result = original.apply(this,arguments);
        try { routeChanged(); } catch (error) { root.console?.warn(error.message); }
        return result;
      };
      root.history[name] = wrapper;
      wrapped.push([name,original,wrapper]);
    }
    container.append(host);
    container.prepend(launcher);
    reset();
    if (usage) { usage.visit(route()); usage.start(); }
    instance = {
      config,refresh:reset,usage:usage?.state,
      teardown() {
        clear();
        for (const [object,event,fn] of listeners) object.removeEventListener(event,fn,true);
        for (const [name,original,wrapper] of wrapped) if (root.history[name] === wrapper) root.history[name] = original;
        observer.disconnect();
        usage?.stop();
        launcher.remove();
        host.remove();
        instance = null;
      }
    };
    return instance;
  }

  /** Reads data-ctx-* from the script tag and, if given, the same-origin mapping file. */
  function fromScript(script) {
    const origins = (script.dataset.ctxOrigins || '').split(/\s+/).filter(Boolean).map(value => portalOrigin(value, 'data-ctx-origins'));
    if (!origins.includes(root.location.origin)) return Promise.resolve(null);
    var data = script.dataset, options = {
      origins, hostStyle: data.ctxStyle === 'host',
      portal: data.ctxPortal, repo: data.ctxRepo, worktree: data.ctxWorktree,
      product: data.ctxProduct, routeSource: data.ctxRouteSource, routeCase: data.ctxRouteCase, workspace: data.ctxWorkspace, routes: {}
    };
    refuseCredentials(data, 'the script tag');
    if (!data.ctxMap) return Promise.resolve(init(options));
    var mapUrl = new URL(data.ctxMap, root.location.href);
    if (mapUrl.origin !== root.location.origin) throw new Error('Contexture blade: the mapping file must be same-origin');
    return root.fetch(mapUrl.href, { credentials: 'omit', cache: 'no-store', redirect: 'error' })
      .then(function (response) {
        if (!response.ok) throw new Error('Contexture blade: mapping file returned ' + response.status);
        if (!data.ctxMapDigest) return response.json();
        return response.text().then(async text => {
          if (!root.crypto?.subtle) throw Error('Contexture blade: cannot verify the mapping file');
          const bytes=await root.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
          const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
          if (digest!==data.ctxMapDigest) throw Error('Contexture blade: stale mapping file, reload the page');
          return JSON.parse(text);
        });
      })
      .then(function (map) {
        refuseCredentials(map || {}, 'the mapping file');
        options.routes = (map && map.routes) || {};
        options.records = (map && map.records) || {};
        options.usage = map && map.usage;
        return init(options);
      });
  }

  var api = {
    compare, reportUrl, categories,
    version: root.document?.currentScript?.dataset.ctxVersion || 'standalone', selection,
    init: init,
    // What the check of this page found, for tests and support.
    coverage: function () { return instance && instance.usage || null; },
    teardown: function () { if (instance) instance.teardown(); },
    isLoopbackHost: isLoopbackHost, portalOrigin: portalOrigin, normalizeScope: normalizeScope,
    normalizeEntry: normalizeEntry, normalizeConfig: normalizeConfig, normalizeRecords: normalizeRecords, recordUrl: recordUrl,
    matchRoute: matchRoute, parseRoute: parseRoute, conflicts: conflicts, recordSelection: recordSelection, todoLabel: todoLabel, usageIndex, fingerprint
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  if (!root.document) return;
  if (root.ContextureBlade) return; // one instance per document
  root.ContextureBlade = api;
  var script = root.document.currentScript;
  if (script && script.dataset && script.dataset.ctxPortal) {
    var start = function () {
      try {
        fromScript(script).catch(function (error) { root.console.warn(error.message); });
      } catch (error) { root.console.warn(error.message); }
    };
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start);
    else start();
  }
})(typeof window !== 'undefined' ? window : globalThis);
