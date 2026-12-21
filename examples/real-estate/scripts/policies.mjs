// Authored expectations for a fictional brokerage. These statements are independent of the code.
// The first rule of a protected group has its own reviewed source file in each implementation.
export const policies = {
  source: {
    title:'Listing authority', action:'Publish reviewed listings', team:'Listing operations', source:'authority',
    description:'Keep incoming broker suggestions out of the public market until a catalog editor has reviewed them.',
    prior:'A newer broker price replaces the display price immediately.',
    reason:'A one-dollar test price from the intake feed appeared on the public listing.',
    rules:[
      ['Reviewed catalog wins','Serve prices from the reviewed catalog even when the incoming feed has a newer price.'],
      ['Pending inventory','Do not expose an incoming listing until it exists in the reviewed catalog.'],
      ['No field merging','A missing detail in the reviewed listing cannot be filled from an unreviewed suggestion.'],
      ['One authority for every view','Use the same reviewed snapshot for search, details and Classic.'],
      ['No intake endpoint','Keep incoming feed data off the public web routes.'],
      ['Keep the source private','Serve individual public records through the API without exposing the reviewed source file.'],
      ['No automatic promotion','Starting or restarting the app must never promote a feed suggestion.'],
      ['Immutable snapshot','A tour request cannot change a reviewed listing.'],
      ['Runtime isolation','The Node and Python processes each read a local copy of the same review snapshot.'],
      ['Synthetic evaluation','Load only the supplied demonstration catalog. Never connect the demo to a live listing provider.']
    ]
  },
  list: {
    title:'Listings', action:'Browse the market', team:'Buyer experience', source:'server', related:['source','home','media'],
    description:'Show a consistent set of homes to buyers across cards, details and bookmarked addresses.',
    rules:[
      ['Unique identities','Make all 100 homes independently addressable by a unique listing ID.'],
      ['Stable public keys','Use an H prefix and three digits, including leading zeroes, in public listing keys.'],
      ['One home per card','Each result represents one listing regardless of how many photos it has.'],
      ['No hidden pages','Return the entire matching set in the sample. Do not cap or paginate results.'],
      ['Whole-dollar prices','Show asking prices in US dollars without cents.'],
      ['At-a-glance facts','Include bedroom count, bathroom count and finished square feet on each card.'],
      ['Location context','Show the neighborhood and Oceanside next to the street address.'],
      ['Direct navigation','Open the matching home detail from either the picture or address on its card.'],
      ['Count after filtering','Report the visible number of homes after search and saved-home filtering.'],
      ['Reset empty results','Offer a route back to the full catalog when no homes match.']
    ]
  },
  search: {
    title:'Search filters', action:'Narrow the results', team:'Buyer experience', source:'search', related:['list','open'],
    description:'Let buyers combine neighborhood, budget, bedroom and event constraints without losing the search in a link.',
    rules:[
      ['Street matching','Ignore case and leading or trailing spaces when searching a street address.'],
      ['District matching','Accept any consecutive part of a neighborhood name.'],
      ['Blank search','An empty location must not filter any listing.'],
      ['Inclusive ceiling','Keep a listing priced exactly at the buyer’s maximum price.'],
      ['Inclusive bedrooms','Include homes with exactly the selected bedroom count or more.'],
      ['Combined constraints','Return only homes that meet every selected filter.'],
      ['No price cap','Treat a blank or zero ceiling as unrestricted.'],
      ['Invalid numbers','Ignore non-integer, negative or over-nine-digit numeric filters.'],
      ['Shareable search','Keep search choices in page query parameters so a copied link can restore them.'],
      ['Public fields only','Location search inspects only street and neighborhood, never a description or photo path.']
    ]
  },
  sort: {
    title:'Results order', action:'Compare homes', team:'Buyer experience', source:'search', related:['list','search'],
    description:'Rank matching homes by price or time on market with stable ties.',
    rules:[
      ['Low to high','The low-price sort places cheaper homes before more expensive ones.'],
      ['High to low','The high-price sort puts the most expensive home first.'],
      ['Newest first','Sort newest homes by ascending elapsed days on market.'],
      ['Default ranking','Keep reviewed catalog order when the buyer has not selected a sort.'],
      ['Tied prices','For equal asking prices preserve the original listing order.'],
      ['Tied listing dates','For homes of the same age preserve the original listing order.'],
      ['Unknown sorting mode','Fall back to reviewed order when a sort key is unsupported.'],
      ['No extra results','Changing the order cannot reintroduce a filtered-out listing.'],
      ['No hidden promotion','An open house does not override the buyer’s selected price ranking.'],
      ['Independent searches','Sorting one request must not mutate the default order for the next buyer.']
    ]
  },
  home: {
    title:'Property details', action:'Inspect a home', team:'Listing operations', source:'authority', related:['source','media','tour'],
    description:'Display listing facts and calculate market age against a fixed demonstration clock.',
    rules:[
      ['Days on market','Calculate whole elapsed days from the listing date to June 12, 2026 UTC.'],
      ['First listing day','A home first listed on the market date shows zero days on market.'],
      ['No negative days','A listing dated ahead of the market clock has an age of zero.'],
      ['Recent arrivals','Mark homes up to seven days old as new unless an open house takes precedence.'],
      ['Consistent asking price','A card and its detail page must agree on the asking price.'],
      ['Detail facts','Include construction style, build year and parking spaces on the detail page.'],
      ['Half baths','Keep half-bath precision on cards and details.'],
      ['Addressable details','Full home details must be available at a direct URL without first running search.'],
      ['Unknown address','Return a missing-record response for an unknown home ID instead of falling back to another property.'],
      ['Listing context','Show the neighborhood and listing key above the details to help buyers distinguish similar addresses.']
    ]
  },
  media: {
    title:'Photo gallery', action:'View listing photos', team:'Buyer experience', source:'shared/market.mjs', related:['list'],
    description:'Offer a lightweight three-image gallery using entirely local, illustrative photography.',
    rules:[
      ['Three views','Every listing has an exterior, kitchen and living room photo.'],
      ['Exterior first','Show the exterior first in search and on the detail page.'],
      ['Card loading','Defer off-screen card pictures until they approach the viewport.'],
      ['No off-site calls','Read images from the local photo library without a third-party request.'],
      ['Keep the property','Changing photos must leave the selected listing unchanged.'],
      ['Keep the request','Changing photos must not clear the selected tour slot.'],
      ['Text alternatives','Include the room or exterior and street address in the image description.'],
      ['Keyboard access','Each gallery view has a labeled button that a keyboard can activate.'],
      ['Return to exterior','Keep the exterior thumbnail available after viewing an interior.'],
      ['Illustrative disclosure','State that sample photos are illustrative, since more than one home can use the same image.']
    ]
  },
  open: {
    title:'Open houses', action:'Plan a weekend visit', team:'Showing desk', source:'search', related:['list','tour'],
    description:'Distinguish public events from private showing requests and display event windows in UTC.',
    rules:[
      ['Event filter','Include only listings with a published open-house window in the open-house view.'],
      ['Weekend dates','The sample only hosts open houses on June 13 and June 14, 2026.'],
      ['Public time window','Display both start and end times in UTC on the detail page.'],
      ['One window','A listing may display at most one public event in the demonstration.'],
      ['Open house badge','Use the event day as the card badge ahead of new-listing or style labels.'],
      ['No public date','Say when no open house is scheduled instead of inventing a time.'],
      ['Separate private tours','Allow a private tour request even when the property has a public event.'],
      ['No reservation required','Viewing an event does not create a tour request.'],
      ['No double counting','Show a property with an event once in the regular market view.'],
      ['Open-house shortcut','The header link opens a filtered search without requiring a street or budget.']
    ]
  },
  saved: {
    title:'Saved homes', action:'Build a shortlist', team:'Buyer experience', source:'shared/market.mjs', related:['list','home'],
    description:'Give buyers an anonymous shortlist that stays in their browser.',
    rules:[
      ['Browser storage','Save only listing IDs in this site’s browser storage.'],
      ['Direct toggle','A second press on the heart removes the saved home.'],
      ['No duplicates','Count each saved ID at most once.'],
      ['Consistent selection','In the same browser origin, a home saved from a card should appear selected on the detail page.'],
      ['Independent demos','Keep saved homes separate between app origins.'],
      ['Filtered shortlist','In the saved view, hide every home that is not on the local shortlist.'],
      ['No server profile','Do not register an account or submit an email address to save a home.'],
      ['Storage fallback','Keep the current page usable when the browser rejects local storage.'],
      ['Accessible selection','Expose saved and unsaved states as pressed and unpressed buttons.'],
      ['Private links','Sharing the saved view must never put a buyer’s saved IDs in the URL.']
    ]
  },
  tour: {
    title:'Private showings', action:'Schedule a showing', team:'Showing desk', source:'tours', related:['home','open','source'],
    description:'Check notice, inventory and slot eligibility before acknowledging a simulated tour request.',
    prior:'Require more than 24 hours of lead time.',
    reason:'An exclusive cutoff rejected a buyer who gave exactly one full day of notice.',
    rules:[
      ['Minimum notice','Accept private showing requests with at least 24 hours of notice, including exactly 24 hours.'],
      ['Short notice','Reject the 23-hour option with a clear minimum-notice explanation.'],
      ['Eligible inventory','Only homes in the reviewed inventory may receive tour requests.'],
      ['Slot validation','Accept only hours from the offered slot list. An unknown slot is an invalid request.'],
      ['Simulation clock','Show all four options relative to Friday, June 12, 2026 at 10 am UTC.'],
      ['Default tour','Select the earliest eligible time by default.'],
      ['One request at a time','Disable the schedule button while the server handles the current request.'],
      ['No external dispatch','A successful simulation must not send a notification or create a live appointment.'],
      ['Confirmation details','Acknowledge the listing ID and selected hours of notice in a successful response.'],
      ['Try again','When the service is unreachable, tell the buyer to try again and re-enable the button.']
    ]
  },
  legacy: {
    title:'Classic retirement', action:'Follow a Classic bookmark', team:'Platform', source:'retirement', related:['source','list','tour'],
    description:'Retire the old navigation entry independently of bookmarked pages, shared services and import clients.',
    prior:'Remove the Classic page, menu item and API together.',
    reason:'Saved links and partner imports still need the read interface after the menu entry disappears.',
    rules:[
      ['Direct route survives','Preserve /classic for buyers with old bookmarks even after hiding its navigation item.'],
      ['Keep legacy API','Retain /api/classic with the same reviewed records as /api/listings.'],
      ['No old navigation','Do not advertise Classic in the public navigation menu.'],
      ['Preserve filters','The older API accepts the current search filters without a redirect.'],
      ['Preserve details','An older listing card links to the current property page by stable ID.'],
      ['No duplicate inventory','Do not maintain a separate Classic copy of the property catalog.'],
      ['Shared showings','Use the current private showing service for buyers arriving from Classic.'],
      ['No destructive retirement','A menu change alone never authorizes deletion of an API, route or record.'],
      ['Review checkpoint','Revisit route usage on July 1, 2026. The date does not automatically retire the page.'],
      ['Removal decision','Removing the remaining routes needs a separate owner decision with an explicit replacement plan.']
    ]
  }
};

// The brokerage's shared vocabulary. Each entry becomes a term record in both products.
// "Avoid" lists words the team agreed to retire, so the guide reports where they remain.
export const glossary = {
  listing:{title:'Listing',area:'Listing operations',aliases:['home','property'],code:['home','listing'],
    definition:'One property offered for sale, shown once in search and on its own detail page.'},
  'listing-id':{title:'Listing ID',area:'Listing operations',aliases:['listing key'],code:['id'],broader:'listing',
    definition:'The public key of a listing: H followed by three digits, such as H007.'},
  'reviewed-catalog':{title:'Reviewed catalog',area:'Listing operations',aliases:['reviewed inventory','review snapshot'],code:['reviewed.json'],
    definition:'The listing data a catalog editor has approved. Every public view reads from it.'},
  'feed-suggestion':{title:'Feed suggestion',area:'Listing operations',aliases:['incoming listing','broker suggestion'],code:['feed.json'],
    definition:'An unreviewed change proposed by the intake feed. It never reaches buyers until it is reviewed.'},
  'asking-price':{title:'Asking price',area:'Buyer experience',aliases:['display price'],code:['price'],
    definition:'The whole-dollar price a seller asks, taken from the reviewed catalog.'},
  neighborhood:{title:'Neighborhood',area:'Buyer experience',aliases:[],code:['district'],
    definition:'The named part of Oceanside a listing belongs to. The data calls it district.'},
  visit:{title:'Home visit',area:'Showing desk',aliases:[],code:[],
    definition:'Any time a buyer sees a home in person.'},
  tour:{title:'Tour',area:'Showing desk',aliases:['private tour'],avoid:['showing'],code:['tour','tours'],broader:'visit',
    definition:'A private, scheduled visit to one listing, booked at least 24 hours ahead.'},
  'open-house':{title:'Open house',area:'Showing desk',aliases:['public event'],code:['open','events'],broader:'visit',
    definition:'A public visit window on a published date. No booking is needed.'},
  'saved-homes':{title:'Saved homes',area:'Buyer experience',aliases:['shortlist'],avoid:['favorites'],code:['saved'],
    definition:'Listings a buyer has marked to compare later. They stay in that browser only.'},
  'days-on-market':{title:'Days on market',area:'Buyer experience',aliases:['market age'],code:['listed'],
    definition:'Whole days between the listing date and the simulation clock.'},
  classic:{title:'Classic',area:'Platform',aliases:['legacy listings page'],code:['classic','legacy'],
    definition:'The retired listings page kept alive at /classic for existing bookmarks.'}
};

// Team expectations added to the shared ontology (contexture/ontology.json).
export const teamOntology = {
  format:'contexture-ontology/1',
  constraints:[
    {id:'screen-shows-feature',kind:'screen',relation:'shows',min:1,severity:'warning',
      message:'Every screen should show at least one feature.'},
    {id:'protected-rule-decided',kind:'business-rule',relation:'decided-by',max:1,severity:'warning',
      message:'A rule should trace to one current decision.'},
    {id:'feature-governed',kind:'feature',relation:'governed-by',min:1,severity:'error',
      message:'Every feature needs at least one business rule.'}
  ]
};
