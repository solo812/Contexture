# Oceanside Realty stakeholder review

These 75 questions cover the same fictional market in the Node and Python apps. The demo uses June 12, 2026 as its market date. The first 50 answers describe policy. Questions 51–65 describe observed buyer behavior. Questions 66–75 cover evidence, feedback and protection.

**December 17, 2026** · All 75 checks passed in each implementation. The first pass on Node found 49 of 50 rules in the six suggestions. The question about an unlisted home missed its rule, and the minimum notice rule ranked fifth. After the search changes, 39 of 50 rules appeared first and all 50 appeared within the top four on each app. Minimum notice moved to first and eligible inventory appeared fourth. These figures apply to the questions below.

Use **Lock** on a written rule to prevent accidental edits. On the locked rule, choose **Review → Protect files** and select the linked files. A reviewer still needs to check whether that list covers every place the business rule applies.

Screenshots from the Node walkthrough show [the full question and suggested answers](../assets/screenshots/oceanside-realty-question.png), [file selection for the price rule](../assets/screenshots/oceanside-realty-protect.png) and [the pending approval queue](../assets/screenshots/oceanside-realty-protected.png).

## Find a policy in Contexture

Choose an Oceanside Realty product, paste the full question into **Search the workspace**, then select the named **Business rule**. The answer is under **Rule wording**. The browser check requires the right rule in the first six suggestions and reads the open record. A matching title by itself does not pass.

### Listing authority

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 1 | Which price wins when a broker sends a newer price? | Reviewed catalog wins | Serve prices from the reviewed catalog even when the incoming feed has a newer price. |
| 2 | Can an incoming listing appear before it is reviewed? | Pending inventory | Do not expose an incoming listing until it exists in the reviewed catalog. |
| 3 | Can we fill a missing detail from an unreviewed suggestion? | No field merging | A missing detail in the reviewed listing cannot be filled from an unreviewed suggestion. |
| 4 | Do Classic, search and details use the same snapshot? | One authority for every view | Use the same reviewed snapshot for search, details and Classic. |
| 5 | Does restarting the app publish a feed suggestion? | No automatic promotion | Starting or restarting the app must never promote a feed suggestion. |

### Listings

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 6 | What format should a public listing ID have? | Stable public keys | Use an H prefix and three digits, including leading zeroes, in public listing keys. |
| 7 | Will a home with multiple photos appear on multiple cards? | One home per card | Each result represents one listing regardless of how many photos it has. |
| 8 | Do buyers have to page through the results? | No hidden pages | Return the entire matching set in the sample. Do not cap or paginate results. |
| 9 | Do asking prices show cents and what currency do we use? | Whole-dollar prices | Show asking prices in US dollars without cents. |
| 10 | Does the displayed count reflect the filtered shortlist? | Count after filtering | Report the visible number of homes after search and saved-home filtering. |

### Search filters

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 11 | Do spaces or capital letters matter in a street search? | Street matching | Ignore case and leading or trailing spaces when searching a street address. |
| 12 | Can I type just part of a neighborhood name? | District matching | Accept any consecutive part of a neighborhood name. |
| 13 | Do homes priced exactly at my maximum price qualify? | Inclusive ceiling | Keep a listing priced exactly at the buyer’s maximum price. |
| 14 | Does three bedrooms mean exactly three or at least three? | Inclusive bedrooms | Include homes with exactly the selected bedroom count or more. |
| 15 | Can I search by a phrase in the description? | Public fields only | Location search inspects only street and neighborhood, never a description or photo path. |

### Results order

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 16 | What order do buyers see before choosing a sort? | Default ranking | Keep reviewed catalog order when the buyer has not selected a sort. |
| 17 | How do we break a tie between equal asking prices? | Tied prices | For equal asking prices preserve the original listing order. |
| 18 | What if two homes have the same listing date? | Tied listing dates | For homes of the same age preserve the original listing order. |
| 19 | What happens if a link contains an unsupported sort? | Unknown sorting mode | Fall back to reviewed order when a sort key is unsupported. |
| 20 | Can an open house jump ahead in the price ranking? | No hidden promotion | An open house does not override the buyer’s selected price ranking. |

### Property details

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 21 | How are days on market calculated? | Days on market | Calculate whole elapsed days from the listing date to June 12, 2026 UTC. |
| 22 | Could a future listing date show negative days? | No negative days | A listing dated ahead of the market clock has an age of zero. |
| 23 | How long does the new listing badge last? | Recent arrivals | Mark homes up to seven days old as new unless an open house takes precedence. |
| 24 | Do we round half baths on the listing card? | Half baths | Keep half-bath precision on cards and details. |
| 25 | What happens if I open an unknown home ID? | Unknown address | Return a missing-record response for an unknown home ID instead of falling back to another property. |

### Photo gallery

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 26 | Which rooms does the photo gallery show? | Three views | Every listing has an exterior, kitchen and living room photo. |
| 27 | Are the images loaded from a third party? | No off-site calls | Read images from the local photo library without a third-party request. |
| 28 | Will changing photos clear my selected tour time? | Keep the request | Changing photos must not clear the selected tour slot. |
| 29 | Can buyers use the gallery with a keyboard? | Keyboard access | Each gallery view has a labeled button that a keyboard can activate. |
| 30 | Why do different houses have the same photo? | Illustrative disclosure | State that sample photos are illustrative, since more than one home can use the same image. |

### Open houses

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 31 | Which weekend dates have open houses? | Weekend dates | The sample only hosts open houses on June 13 and June 14, 2026. |
| 32 | Can a listing have two public events? | One window | A listing may display at most one public event in the demonstration. |
| 33 | What does a buyer see if no open house is scheduled? | No public date | Say when no open house is scheduled instead of inventing a time. |
| 34 | Can I still request a private tour during an open house weekend? | Separate private tours | Allow a private tour request even when the property has a public event. |
| 35 | Does viewing an event make a reservation? | No reservation required | Viewing an event does not create a tour request. |

### Saved homes

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 36 | What do we store in the browser when I save a home? | Browser storage | Save only listing IDs in this site’s browser storage. |
| 37 | Can I see the same saved homes in both demos? | Independent demos | Keep saved homes separate between app origins. |
| 38 | Do buyers need an email address or an account to save homes? | No server profile | Do not register an account or submit an email address to save a home. |
| 39 | What happens if the browser blocks local storage? | Storage fallback | Keep the current page usable when the browser rejects local storage. |
| 40 | Does sharing a link reveal my saved listing IDs? | Private links | Sharing the saved view must never put a buyer’s saved IDs in the URL. |

### Private showings

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 41 | Can I schedule a tour with less than one day's notice? | Minimum notice | Accept private showing requests with at least 24 hours of notice, including exactly 24 hours. |
| 42 | Can a buyer request a tour for an unlisted property? | Eligible inventory | Only homes in the reviewed inventory may receive tour requests. |
| 43 | What if someone requests a time outside the offered slots? | Slot validation | Accept only hours from the offered slot list. An unknown slot is an invalid request. |
| 44 | Does a successful tour send a notification or create a real appointment? | No external dispatch | A successful simulation must not send a notification or create a live appointment. |
| 45 | Can I retry a showing if the service is unreachable? | Try again | When the service is unreachable, tell the buyer to try again and re-enable the button. |

### Classic retirement

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 46 | Does my old Classic bookmark still work? | Direct route survives | Preserve /classic for buyers with old bookmarks even after hiding its navigation item. |
| 47 | Can partners still read listings through the Classic API? | Keep legacy API | Retain /api/classic with the same reviewed records as /api/listings. |
| 48 | Will the old API accept the current search filters? | Preserve filters | The older API accepts the current search filters without a redirect. |
| 49 | When do we review whether to retire the Classic page? | Review checkpoint | Revisit route usage on July 1, 2026. The date does not automatically retire the page. |
| 50 | Who can remove the remaining routes and what plan is required? | Removal decision | Removing the remaining routes needs a separate owner decision with an explicit replacement plan. |

A private tour and a public event can coexist on one listing. The tour still has to use an offered time and meet the 24-hour minimum. The guide makes no promise of a slot during the public event itself.

## Shop as a buyer

Start at the Oceanside Realty home page. Run these steps in order in a fresh browser for each app.

| # | Stakeholder question | Where to look | Observed answer |
|---|---|---|---|
| 51 | How much inventory is available? | Buy | 100 homes, with 100 visible cards. |
| 52 | How many homes can I visit at an open house? | Open houses | 34 homes have a published event. |
| 53 | How many Park Hill open houses have 3 or more beds and cost up to $750,000? | Keep Open houses selected, enter Park Hill, set the price and bedroom filters, press Search | Five homes match all four constraints. |
| 54 | Will my colleague get the same results from the link? | Open the search address in a fresh browser | Yes. The same five addresses appear in the same order with all four filters selected. |
| 55 | Can a buyer recover from a search for a nonexistent street? | Search for Nowhere, then Browse all homes | The page shows zero homes and offers a way back to all 100. |
| 56 | What is the cheapest home? | Sort by Price ↑ and search | 150 Bay Street at $238,000. |
| 57 | What is the most expensive home? | Sort by Price ↓ and search | 761 Lowell Place at $1,117,000. |
| 58 | Which property appears first when I ask for the newest? | Sort by Newest and search | 1203 Fairmont Avenue, listed for zero days. |
| 59 | What are the price, area, beds and baths for 124 Woodland Way? | Buy → 124 Woodland Way | H001 in Park Hill costs $567,000 and has 1,813 square feet, 3 bedrooms and 2.5 bathrooms. |
| 60 | When was that house built and how much parking does it have? | Scroll to the facts under the description | It is a 2016 modern farmhouse with one parking space. |
| 61 | When can I see this property without a private booking? | Read the open house notice | Saturday, June 13, 2026, from 13:00 to 15:00 UTC. |
| 62 | Can I inspect the kitchen and living room without losing my chosen tour? | Choose 48 hours, activate both interior thumbnails, then Exterior | Yes. The photos change and the 48-hour selection stays in place. |
| 63 | What happens if I try the 23-hour option? | Request a private tour → 23 h → Schedule a showing | Oceanside Realty asks for at least 24 hours of notice and lets me try again. |
| 64 | Can I immediately retry at exactly 24 hours? | Choose 24 h and submit again | Yes. The confirmation names H001 and 24 hours and says this is a simulation. |
| 65 | Does my shortlist survive a reload and can I undo a save? | Heart → Saved → reload → heart | H001 remains the only saved home after reload. Removing it empties the shortlist and resets the count. |

## Review and protect the product

Enter Contexture through **Guide ↗** in each market. Changes below are made only in a fresh, temporary test workspace with a synthetic reviewer. Leave any existing proposals in a shared installation alone.

| # | Stakeholder question | Where to look | Observed answer |
|---|---|---|---|
| 66 | Who owns the private tour cutoff and what is its authority? | Search Minimum notice → Business rule → Ownership and authority | The Showing desk owns it under the Oceanside Realty demonstration policy. |
| 67 | Why did the team start accepting exactly one day of notice? | Minimum notice → Rationale | The old exclusive cutoff rejected a buyer who gave exactly a full day of notice. |
| 68 | What would change if we relaxed notice? | Minimum notice → Rule → linked features and tests | Review the Private showings feature, Schedule a showing operation, previous decision and 24-hour test. The protected file implements the tour check. Recheck both sides of the boundary. |
| 69 | Is the 24-hour test proof of a successful run? | Search “A full day of notice” and open both Test and Source analysis | No. The authored test expects HTTP 200 at 24 hours. Source analysis identifies the status check. Neither record has a run receipt in the fresh guide. |
| 70 | How can I flag a problem for the team without changing the rule? | Minimum notice → Requests → Must change → High → Send request, then Requests in the sidebar | The high-priority thread appears in the inbox. The protected wording remains in effect. |
| 71 | Which policies already need permission? | Business rules → open each rule → Changes to this rule require approval | Each fresh product protects Reviewed catalog wins, Minimum notice and Direct route survives. |
| 72 | Where can I see which changes need my approval? | Business rules → Change approvals needed | The count includes only protected rules with a pending change. A selected request opens on its rule. |
| 73 | Can I lock the maximum price boundary and the privacy of saved homes without typing file paths? | Search Inclusive ceiling and Browser storage, open each Business rule → Lock → Review → Protect files → Primary implementation → Submit for review | Yes. The review shows the existing rule, proposed file, reason and checks. Each protection takes effect only after separate approval. |
| 74 | Does approving protection also give an agent permission to edit the implementation? | Read Files linked to this rule and the approval, then check Change approvals needed | No. Each product now has five protected rules. Both configured pre-edit hooks still deny edits to the newly mapped files and give a review link. |
| 75 | If someone tries to remove a protection, can I refuse and recover who decided what? | Browser storage → Propose change → Protected paths → clear → Submit → Deny change → reload → History → select the earlier approval | Yes. The removal warning precedes the decision. The original mapping survives denial, and the history retains the reviewer, time, note and prior approval. |

## Reproduce the review

Follow the [browser setup](verification-1.4.md#repeat-it). From the software checkout, run the following command and check that both tests pass with zero skips.

```sh
node --test --test-name-pattern='Oceanside Realty stakeholder' tests/consumer-journey.test.mjs
```

The [browser walkthrough](../tests/oceanside-realty-stakeholder.mjs) reads the first 50 questions and expected answers from this page. It uses the market, its Guide link, the search box, suggested records, inbox and review screens. The remaining checks use buyer interactions and visible labels, values and messages. For edit enforcement it also passes representative edit requests to the configured Codex and Claude hook commands. No model session participates.

The price mapping covers `apps/node/api/search.mjs` or `apps/python/search.py`. The shortlist mapping covers `shared/market.mjs`. The suite checks these paths before, during and after approval. Each product gets its own temporary repository, so changes to shared files in a single multi-product repository need separate cross-product review. The tests discard the reviewer credential, proposals and mappings. They leave the three original protections in the running Oceanside Realty demo untouched.
