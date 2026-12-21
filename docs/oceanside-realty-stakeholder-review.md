# Oceanside Realty stakeholder review

These 75 questions cover the same fictional market in the Node and Python apps. The demo uses June 12, 2026 as its market date. The first 50 answers describe policy. Questions 51–65 describe observed buyer behavior. Questions 66–75 cover evidence, feedback and protection.

**December 21, 2026 · 1.6 demonstration.** All 75 checks passed in each market. Workspace search found every one of the first 50 rules within five suggestions and ranked 45 first. The walkthrough checked the full wording on each rule page.

Use **Lock** on a written rule to prevent accidental edits. On the locked rule, choose **Review → Protect files** and select the linked files. A reviewer still needs to check whether that list covers every place the business rule applies.

Screenshots from the Node walkthrough show [the full question and suggested answers](../assets/screenshots/oceanside-realty-question.png), [file selection for the price rule](../assets/screenshots/oceanside-realty-protect.png) and [the pending approval queue](../assets/screenshots/oceanside-realty-protected.png).

## Find a policy in Contexture

Choose an Oceanside Realty product, paste the full question into **Search the workspace**, then select the named **Business rule**. The answer is under **Rule wording**. The browser check requires the right rule in the first six suggestions and reads the open record. A matching title by itself does not pass.

### Listing authority

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 1 | Which price wins when a broker sends a newer price? | Approved asking prices | Buyers see the asking price in the reviewed catalog even when a broker sends a newer price. |
| 2 | Can an incoming listing appear before it is reviewed? | When a listing becomes public | Buyers can see an incoming listing only after a catalog editor approves it for the reviewed catalog. |
| 3 | Can we fill a missing detail from an unreviewed suggestion? | Missing listing details | A missing detail stays blank until an editor approves the broker’s suggestion. |
| 4 | Do Classic, search and details show the same reviewed listing? | The same listing in every view | Buyers see the same reviewed listing in search results, property details and Classic. |
| 5 | Does reopening the site publish pending broker suggestions? | Pending suggestions stay pending | When the site reopens, each pending broker suggestion still needs an editor’s approval before publication. |

### Listings

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 6 | What format should a public listing number have? | Listing number format | Every public listing number starts with H followed by three digits, including leading zeroes, as in H007. |
| 7 | Will a home with multiple photos appear on multiple cards? | One home per card | A home appears on one card in search results, however many photos it has. |
| 8 | Do buyers have to page through the results? | All matches on one page | Buyers see every matching home on one page, with no limit on the number of results. |
| 9 | Do asking prices show cents and what currency do we use? | Whole-dollar prices | Buyers see asking prices in US dollars without cents. |
| 10 | Does the displayed count reflect the filtered shortlist? | Number of matching homes | The count includes only homes buyers can see after applying their search and saved homes filters. |

### Search filters

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 11 | Do spaces or capital letters matter in a street search? | Street address searches | Capital letters and extra spaces at the start or end of a street address make no difference to search results. |
| 12 | Can I type just part of a neighborhood name? | Partial neighborhood names | Buyers can search for any consecutive part of a neighborhood name. |
| 13 | Do homes priced exactly at my maximum price qualify? | Homes at the maximum price | A home priced exactly at the buyer’s maximum price qualifies. More expensive homes do not. |
| 14 | Does three bedrooms mean exactly three or at least three? | Minimum number of bedrooms | A search for three or more bedrooms includes homes with exactly three bedrooms and any home with more. The same rule applies to every minimum. |
| 15 | Can I search by a phrase in the description? | What a location search covers | A location search matches only the street address and neighborhood. Words in the property description or photo names do not count. |

### Results order

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 16 | What order do buyers see before choosing a sort? | Default listing order | Before buyers choose a sort order, homes appear in reviewed catalog order. |
| 17 | How do we break a tie between equal asking prices? | Tied asking prices | When buyers sort by price, homes with equal asking prices keep their original listing order. |
| 18 | What if two homes have the same listing date? | Tied listing dates | When buyers sort by newest, homes with the same number of days on market keep their original listing order. |
| 19 | What happens if a link contains an unsupported sort? | Unavailable sort choices | If a saved link asks for an unsupported sort order, buyers see homes in reviewed catalog order. |
| 20 | Can an open house jump ahead in the price ranking? | Open houses and price ranking | An open house never moves a home ahead of its place in the buyer’s chosen price ranking. |

### Property details

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 21 | How are days on market calculated? | Days on market | Days on market counts the full days since the listing date, measured on June 12, 2026 in UTC for this demonstration. |
| 22 | Could a future listing date show negative days? | Future listing dates | A home with a future listing date shows zero days on market. |
| 23 | How long does the new listing badge last? | New listing badge | A home carries the new listing badge through its seventh day on market. An open house takes priority over that badge. |
| 24 | Do we round half baths on the listing card? | Half baths | Listing cards and property details count a half bath as half a bathroom, so two full baths and a half bath appear as 2.5 baths. |
| 25 | What happens if I open an unknown home ID? | Unknown listing numbers | If a listing number is unknown, buyers learn that the home cannot be found. They never see a different home in its place. |

### Photo gallery

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 26 | Which rooms does the photo gallery show? | Three views of each home | Every listing includes an exterior photo, a kitchen photo and a living room photo. |
| 27 | Are the images loaded from a third party? | Where photos come from | Buyers see photos from the brokerage’s own library. Viewing them sends no request to a third party. |
| 28 | Will changing photos clear my selected tour time? | Keeping a chosen tour time | Changing photos leaves the buyer’s selected tour time in place. |
| 29 | Can buyers use the gallery with a keyboard? | Keyboard access to photos | Buyers can use a keyboard to choose any photo by its labeled button. |
| 30 | Why do different houses have the same photo? | Illustrative photos | Buyers must be told that sample photos are illustrative because different homes may share the same photo. |

### Open houses

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 31 | Which weekend dates have open houses? | Open house weekend dates | The only open house dates in this market are June 13 and June 14, 2026. |
| 32 | Can a listing have two public events? | One open house per listing | A listing can advertise at most one public event, even if the brokerage has two open house dates. |
| 33 | What does a buyer see if no open house is scheduled? | No open house scheduled | If no open house is scheduled, the listing says so and gives no date or time. |
| 34 | Can I still request a private tour during an open house weekend? | Private tours at open house listings | Buyers may still request a private tour for a home with an open house. |
| 35 | Does viewing an event make a reservation? | Viewing an event makes no reservation | Reading about an open house does not book a visit or request a private tour. |

### Saved homes

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 36 | Where are my saved homes kept and what is on my shortlist? | Where saved homes are kept | A buyer’s shortlist stays in the browser they used to save the homes. It contains only listing numbers. |
| 37 | Can I see the same saved homes in both demos? | Separate shortlists for each market | Buyers who use both demonstration markets have a separate list of saved homes on each site. |
| 38 | Do buyers need an email address or an account to save homes? | Saving without an account | Buyers can save homes without an account or an email address. |
| 39 | Can I still browse if my browser blocks saving homes? | When the browser cannot save homes | If the browser blocks saving, buyers can still browse and change their shortlist on the current page. |
| 40 | Does sharing a link reveal my saved listing IDs? | Sharing a shortlist link | Sharing a link to Saved homes never reveals which listing numbers the buyer saved. |

### Private showings

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 41 | Can I schedule a tour with less than one day's notice? | Minimum notice | Buyers must request a private tour at least 24 hours in advance. Exactly 24 hours of notice is enough. |
| 42 | Can a buyer request a tour for an unlisted property? | Homes eligible for tours | Buyers can request a tour only for a home in the reviewed catalog. An unlisted property is ineligible. |
| 43 | What if someone requests a time outside the offered slots? | Available tour times | Buyers must choose an offered tour time. Requests for any other time are declined. |
| 44 | Does a successful tour send a notification or create a real appointment? | Practice tours only | A successful tour request in the demonstration sends no notification and makes no real appointment. |
| 45 | Can I retry a tour request if the brokerage cannot be reached? | Retrying a tour request | If the brokerage cannot be reached, buyers are invited to try again and can resubmit their request. |

### Classic retirement

| # | Stakeholder question | Open this rule | Answer in the guide |
|---|---|---|---|
| 46 | Does my old Classic bookmark still work? | Classic bookmarks still work | Buyers can still open an old Classic bookmark after Classic disappears from the menu. |
| 47 | Can partners still get reviewed listings through Classic? | Classic listings for partners | Partners using Classic continue to receive the same reviewed listings as buyers on the current site. |
| 48 | Can Classic partners use the current search filters? | Search filters for Classic partners | Partners can use the current search filters through Classic without switching to a new address. |
| 49 | When do we review whether to retire the Classic page? | Classic retirement review | On July 1, 2026, the brokerage will review who still uses Classic. The page stays open after that date unless the owner decides otherwise. |
| 50 | Who can end Classic access and what replacement plan is required? | Who can end Classic access | Ending access to Classic for buyers or partners requires a separate owner decision and an explicit replacement plan. |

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
| 70 | How can I flag a problem for the team without changing the rule? | Minimum notice → Requests → Must change → High → Send request, then Stakeholder requests in the sidebar | The high-priority thread appears in the inbox. The protected wording remains in effect. |
| 71 | Which policies already need permission? | Business rules → open each rule → Changes to this rule require approval | Each fresh product protects Approved asking prices, Minimum notice and Classic bookmarks still work. |
| 72 | Where can I see which changes need my approval? | Business rules → Rule approvals | The count includes only protected rules with a pending change. A selected request opens on its rule. |
| 73 | Can I lock the maximum price boundary and the privacy of saved homes without typing file paths? | Search Homes at the maximum price and Where saved homes are kept, open each Business rule → Lock → Review → Protect files → Primary implementation → Submit for review | Yes. The review shows the existing rule, proposed file, reason and checks. Each protection takes effect only after separate approval. |
| 74 | Does approving protection also give an agent permission to edit the implementation? | Read Files linked to this rule and the approval, then check Rule approvals | No. Each product now has five protected rules. Both configured pre-edit hooks still deny edits to the newly mapped files and give a review link. |
| 75 | If someone tries to remove a protection, can I refuse and recover who decided what? | Where saved homes are kept → Propose change → Protected paths → clear → Submit → Deny change → reload → History → select the earlier approval | Yes. The removal warning precedes the decision. The original mapping survives denial, and the history retains the reviewer, time, note and prior approval. |

## Reproduce the review

Follow the [browser setup](verification-1.4.md#repeat-it). From the software checkout, run the following command and check that both tests pass with zero skips.

```sh
node --test --test-name-pattern='Oceanside Realty stakeholder' tests/consumer-journey.test.mjs
```

The [browser walkthrough](../tests/oceanside-realty-stakeholder.mjs) reads the first 50 questions and expected answers from this page. It uses the market, its Guide link, the search box, suggested records, inbox and review screens. The remaining checks use buyer interactions and visible labels, values and messages. For edit enforcement it also passes representative edit requests to the configured Codex and Claude hook commands. No model session participates.

The price mapping covers `apps/node/api/search.mjs` or `apps/python/search.py`. The shortlist mapping covers `shared/market.mjs`. The suite checks these paths before, during and after approval. Each product gets its own temporary repository, so changes to shared files in a single multi-product repository need separate cross-product review. The tests discard the reviewer credential, proposals and mappings. They leave the three original protections in the running Oceanside Realty demo untouched.
