# Usage coverage: find what the crawler missed

**Status: built in 0.14.2.** Owner request, 15 December 2026: real use of the application must prove that every page, control and dependency is accounted for, and anything missed must go back to Contexture and through the full profiling process.

## In one minute

1. Contexture crawls the source and builds a small index of everything it knows.
2. The script on every page checks what is really happening against that index, inside the browser.
3. If everything is known and described, nothing is sent.
4. If something is missing, or a known page still lacks its rules or description, the page reports that once. Contexture stores it.
5. The plugin crawls again, profiles what is still missing, and closes the item only when the index has it.

Use never creates documentation by itself. It only proves what is there or asks for what is not.

## What is checked

| Seen in the browser | Compared with | Counts as missed when |
|---|---|---|
| Page address and tab | Every page route | No page matches |
| Requests the page makes to its own server | Every server action the crawler found | No action matches |
| Page and request together | The actions linked to that page | Both are known but the link is not |
| Forms, buttons, dialogs and tabs with a stable name | The controls in that page's templates | The page has no such control |
| Scripts from the application | The page's known scripts | The script is not linked to the page |

An ASP.NET page also answers with its defaults written out, such as `/Orders/Index` for `/Orders`. The index keeps these spellings in `surface.aliases`, so they count as the same page. An address with a page of its own keeps that page.

A control is matched by the names found in the source, including names passed to a component model and names with a variable part. A name that exists only in data, such as a field of a form that a customer designs, cannot be found in the source. It stays listed until the owner adds it to `notOurs` with a reason.

A known page also carries four marks: feature, rules, description and evidence that is still current. A page with a missing mark is **thin**, not missed. Its visits are counted, so the most used thin pages are profiled first.

## Speed

The answer must be ready in under 10 ms. The check needs no network call, because the index arrives with the page map the script already loads.

Measured on 15 December 2026 against the real FD catalogs:

| | FD Maintain | FD Command |
|---|---|---|
| Pages and tabs | 254 | 212 |
| Server actions | 1,154 | 476 |
| Index size | 99 KB (28 KB compressed) | 36 KB (11 KB compressed) |
| Address check of a page in Chrome | 0.1 to 0.3 ms | 0.1 to 0.2 ms |

- The address is checked at once, and again on every in-page navigation.
- Requests are checked as they finish. Controls are checked in idle time, in slices of at most 5 ms.
- A test fails when one request check against 5,000 actions takes 1 ms or more at the 95th percentile.
- A product whose index passes 250 KB keeps the checks of pages, actions and controls. It gives up the check of which page uses which action, and the build says so.

## What is sent

Only on a miss, once per item and session, in one small background message:

```json
{"format":"contexture-usage/1","index":"0123456789abcdef","items":[
  {"kind":"action","page":"/:tenant/Customers/Details/:id","shape":"/:value/api/labels/:value/print"}]}
```

- **Never sent:** query values, form values, page text, request or response bodies, headers, cookies and user names.
- Every part of an address that can hold a customer, record or file becomes `:value` in the browser. The index knows those positions. One unknown word stays readable where the application itself only uses fixed text, because that word is usually the missed page.
- In the names of controls, numbers and GUIDs become `*`.
- The message goes only to Contexture on the same computer. If Contexture is off, the page stays quiet for ten minutes and then reports the same miss again.

## How Contexture receives it

- One new write-only address accepts misses. It returns no data.
- It accepts only the exact application origins in that product's `inspector.json`, at most 8 KB and 100 items per message, with a rate limit. Every other address keeps refusing other origins.
- Misses are stored in Contexture's private state, not in the host's Git files. Equal shapes are one item with a count, first seen and last seen.

## From a miss to a profile

| State | What happens |
|---|---|
| **New** | Stored. Shown in the portal under Coverage, most used first |
| **Crawl** | The plugin refreshes from source. New code is usually found here, with no AI |
| **Profile** | Still incomplete: the item goes first in the Document product queue, for its feature, rules, code path, tests and description |
| **Closed** | The new index contains it. A missing link between a known page and a known action also closes after a re-scan, because use has proven it |
| **Crawler gap** | The source has it but the crawler cannot see it. This is a Contexture defect, with the shape as its test case. It is never patched by hand in the host |
| **Not ours** | The owner agrees to leave it out, such as a third-party path. It goes into `notOurs` in the host's `inspector.json` with the reason, and stays listed |

A new agent session re-scans when something new was missed, then tells the agent what is left. `agent.mjs lookup --product PRODUCT --missed` lists it, and **Document product** takes it first. No agent starts by itself.

## Limits to state plainly

- It proves only what someone used. The crawler still covers the rest.
- A button without an ID, name, action or marker has no stable name. The page shows how many there are.
- The browser lists a request's address, not its method, so a match on any method counts.
- Background jobs and server-to-server calls never reach the browser. Only the crawler finds those.
- A matching page proves that Contexture knows it, not that its rules are right.

## Acceptance checks

1. A fully known page sends nothing, and its address check takes under 10 ms in Chrome on the local stack.
2. A page removed from the index is reported once, appears in Coverage, and closes after a refresh finds it.
3. A request whose page link is unknown is reported as a missing link, not a missing action.
4. A visit with a customer name, record number, search text and form input sends none of them.
5. A message from an unlisted origin is refused, and every other address still refuses other origins.
6. With Contexture stopped, the application works the same and shows no error.
7. An item the crawler cannot find becomes a crawler gap and is never closed by hand-written host data.
