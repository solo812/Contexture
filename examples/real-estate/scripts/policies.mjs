// Authored expectations for a fictional brokerage. These statements are independent of the code.
// The first rule of a protected group has its own reviewed source file in each implementation.
export const policies = {
  source: {
    title:'Listing authority', action:'Publish reviewed listings', team:'Listing operations', source:'authority',
    description:'Keep incoming broker suggestions out of the public market until a catalog editor has reviewed them.',
    prior:'A newer broker price replaces the display price immediately.',
    reason:'A one-dollar test price from the intake feed appeared on the public listing.',
    rules:[
      ['Approved asking prices','Buyers see the asking price in the reviewed catalog even when a broker sends a newer price.'],
      ['When a listing becomes public','Buyers can see an incoming listing only after a catalog editor approves it for the reviewed catalog.'],
      ['Missing listing details','A missing detail stays blank until an editor approves the broker’s suggestion.'],
      ['The same listing in every view','Buyers see the same reviewed listing in search results, property details and Classic.'],
      ['Who can see broker suggestions','Buyers cannot see a broker’s pending suggestions, even if they know where to look.'],
      ['Public access to the catalog','Buyers can view published listings, but the brokerage’s original catalog file stays private.'],
      ['Pending suggestions stay pending','When the site reopens, each pending broker suggestion still needs an editor’s approval before publication.'],
      ['Tour requests leave listings unchanged','Requesting a tour cannot change the price or any other detail of a reviewed listing.'],
      ['One catalog for both markets','Both demonstration markets use the same approved listings. Each keeps its own copy of the reviewed catalog.'],
      ['Fictional listings only','The demonstration market may offer only the supplied fictional homes. Live listings are excluded.']
    ]
  },
  list: {
    title:'Listings', action:'Browse the market', team:'Buyer experience', source:'server', related:['source','home','media'],
    description:'Show a consistent set of homes to buyers across cards, details and bookmarked addresses.',
    rules:[
      ['A distinct listing for every home','Each of the 100 homes has its own listing number so a buyer can return to that home directly.'],
      ['Listing number format','Every public listing number starts with H followed by three digits, including leading zeroes, as in H007.'],
      ['One home per card','A home appears on one card in search results, however many photos it has.'],
      ['All matches on one page','Buyers see every matching home on one page, with no limit on the number of results.'],
      ['Whole-dollar prices','Buyers see asking prices in US dollars without cents.'],
      ['Facts on each listing card','Each listing card shows bedrooms, bathrooms and finished square feet.'],
      ['Location on each listing','Buyers see the neighborhood and city of Oceanside alongside the street address.'],
      ['Opening a listing','Buyers can open a home’s details by choosing its photo or street address.'],
      ['Number of matching homes','The count includes only homes buyers can see after applying their search and saved homes filters.'],
      ['When no homes match','If no homes match, buyers can return to all listings in one step.']
    ]
  },
  search: {
    title:'Search filters', action:'Narrow the results', team:'Buyer experience', source:'search', related:['list','open'],
    description:'Let buyers combine neighborhood, budget, bedroom and event constraints without losing the search in a link.',
    rules:[
      ['Street address searches','Capital letters and extra spaces at the start or end of a street address make no difference to search results.'],
      ['Partial neighborhood names','Buyers can search for any consecutive part of a neighborhood name.'],
      ['No location preference','When buyers leave the location blank, homes in all neighborhoods qualify.'],
      ['Homes at the maximum price','A home priced exactly at the buyer’s maximum price qualifies. More expensive homes do not.'],
      ['Minimum number of bedrooms','A search for three or more bedrooms includes homes with exactly three bedrooms and any home with more. The same rule applies to every minimum.'],
      ['Combining search choices','A home qualifies only if it meets every filter the buyer selects.'],
      ['No price limit','A blank maximum price or a maximum of zero lets buyers see homes at any price.'],
      ['Invalid price or bedroom limits','A price or bedroom limit has no effect unless it is a whole number from 0 to 999,999,999 written with at most nine digits.'],
      ['Sharing a search','When buyers share a search link, the recipient sees the same search choices.'],
      ['What a location search covers','A location search matches only the street address and neighborhood. Words in the property description or photo names do not count.']
    ]
  },
  sort: {
    title:'Results order', action:'Compare homes', team:'Buyer experience', source:'search', related:['list','search'],
    description:'Rank matching homes by price or time on market with stable ties.',
    rules:[
      ['Lowest price first','Buyers who choose the lowest price first see homes in order from least to most expensive.'],
      ['Highest price first','Buyers who choose the highest price first see homes in order from most to least expensive.'],
      ['Newest listings first','Buyers who choose newest first see homes with the fewest days on market first.'],
      ['Default listing order','Before buyers choose a sort order, homes appear in reviewed catalog order.'],
      ['Tied asking prices','When buyers sort by price, homes with equal asking prices keep their original listing order.'],
      ['Tied listing dates','When buyers sort by newest, homes with the same number of days on market keep their original listing order.'],
      ['Unavailable sort choices','If a saved link asks for an unsupported sort order, buyers see homes in reviewed catalog order.'],
      ['Search choices still apply','Changing the order of results never brings back homes excluded by the buyer’s filters.'],
      ['Open houses and price ranking','An open house never moves a home ahead of its place in the buyer’s chosen price ranking.'],
      ['Each buyer chooses independently','One buyer’s sort choice cannot change the listing order another buyer sees.']
    ]
  },
  home: {
    title:'Property details', action:'Inspect a home', team:'Listing operations', source:'authority', related:['source','media','tour'],
    description:'Display listing facts and calculate market age against a fixed demonstration clock.',
    rules:[
      ['Days on market','Days on market counts the full days since the listing date, measured on June 12, 2026 in UTC for this demonstration.'],
      ['First listing day','A home listed today shows zero days on market.'],
      ['Future listing dates','A home with a future listing date shows zero days on market.'],
      ['New listing badge','A home carries the new listing badge through its seventh day on market. An open house takes priority over that badge.'],
      ['Consistent asking price','Buyers see the same asking price on the listing card and the property details page.'],
      ['Property details for buyers','The property details include construction style, year built and number of parking spaces.'],
      ['Half baths','Listing cards and property details count a half bath as half a bathroom, so two full baths and a half bath appear as 2.5 baths.'],
      ['Opening a home from a link','Buyers with a link to a home can see its full details without searching first.'],
      ['Unknown listing numbers','If a listing number is unknown, buyers learn that the home cannot be found. They never see a different home in its place.'],
      ['Distinguishing similar addresses','The neighborhood and listing number appear above the property details so buyers can tell similar addresses apart.']
    ]
  },
  media: {
    title:'Photo gallery', action:'View listing photos', team:'Buyer experience', source:'shared/market.mjs', related:['list'],
    description:'Offer a lightweight three-image gallery using entirely local, illustrative photography.',
    rules:[
      ['Three views of each home','Every listing includes an exterior photo, a kitchen photo and a living room photo.'],
      ['Exterior first','The first photo buyers see in search results and property details shows the exterior.'],
      ['Photos as buyers browse','As buyers scroll, the site waits until a listing is nearly in view before loading its photo.'],
      ['Where photos come from','Buyers see photos from the brokerage’s own library. Viewing them sends no request to a third party.'],
      ['Photos of the selected home','Buyers stay on the same listing when they change photos.'],
      ['Keeping a chosen tour time','Changing photos leaves the buyer’s selected tour time in place.'],
      ['Photo descriptions','Each photo description names the street address and the room or exterior shown.'],
      ['Keyboard access to photos','Buyers can use a keyboard to choose any photo by its labeled button.'],
      ['Returning to the exterior','After viewing a room, buyers can still choose the exterior photo.'],
      ['Illustrative photos','Buyers must be told that sample photos are illustrative because different homes may share the same photo.']
    ]
  },
  open: {
    title:'Open houses', action:'Plan a weekend visit', team:'Showing desk', source:'search', related:['list','tour'],
    description:'Distinguish public events from private showing requests and display event windows in UTC.',
    rules:[
      ['Homes with open houses','The open house list includes only homes with a published time for a public visit.'],
      ['Open house weekend dates','The only open house dates in this market are June 13 and June 14, 2026.'],
      ['Open house hours','Buyers see both the start and end times of the open house in UTC on the listing.'],
      ['One open house per listing','A listing can advertise at most one public event, even if the brokerage has two open house dates.'],
      ['Open house badge','When a home has an open house, the listing card highlights the event day ahead of the new listing badge or home style.'],
      ['No open house scheduled','If no open house is scheduled, the listing says so and gives no date or time.'],
      ['Private tours at open house listings','Buyers may still request a private tour for a home with an open house.'],
      ['Viewing an event makes no reservation','Reading about an open house does not book a visit or request a private tour.'],
      ['One result per home','A home with an open house still appears only once in the regular market results.'],
      ['Browsing all open houses','Buyers can open the full list of open houses from the main menu without entering a street or budget.']
    ]
  },
  saved: {
    title:'Saved homes', action:'Build a shortlist', team:'Buyer experience', source:'shared/market.mjs', related:['list','home'],
    description:'Give buyers an anonymous shortlist that stays in their browser.',
    rules:[
      ['Where saved homes are kept','A buyer’s shortlist stays in the browser they used to save the homes. It contains only listing numbers.'],
      ['Removing a saved home','Choosing the heart a second time removes the home from the buyer’s shortlist.'],
      ['Counting saved homes','Each home counts only once on a buyer’s shortlist.'],
      ['Recognizing a saved home','When buyers save a home in search results, the property details also show it as saved in that browser on the same site.'],
      ['Separate shortlists for each market','Buyers who use both demonstration markets have a separate list of saved homes on each site.'],
      ['Viewing a shortlist','Buyers who open Saved homes see only listings on their shortlist.'],
      ['Saving without an account','Buyers can save homes without an account or an email address.'],
      ['When the browser cannot save homes','If the browser blocks saving, buyers can still browse and change their shortlist on the current page.'],
      ['Knowing which homes are saved','The heart button tells buyers, including those using a screen reader, whether the home is saved.'],
      ['Sharing a shortlist link','Sharing a link to Saved homes never reveals which listing numbers the buyer saved.']
    ]
  },
  tour: {
    title:'Private showings', action:'Schedule a showing', team:'Showing desk', source:'tours', related:['home','open','source'],
    description:'Check notice, inventory and slot eligibility before acknowledging a simulated tour request.',
    prior:'Require more than 24 hours of lead time.',
    reason:'A buyer who gave exactly one full day of notice was turned away.',
    rules:[
      ['Minimum notice','Buyers must request a private tour at least 24 hours in advance. Exactly 24 hours of notice is enough.'],
      ['Too little notice','A buyer who requests a tour 23 hours in advance receives a refusal explaining the 24-hour minimum.'],
      ['Homes eligible for tours','Buyers can request a tour only for a home in the reviewed catalog. An unlisted property is ineligible.'],
      ['Available tour times','Buyers must choose an offered tour time. Requests for any other time are declined.'],
      ['How tour times are measured','All four tour options count from Friday, June 12, 2026 at 10 am UTC in this demonstration.'],
      ['First available tour','The earliest eligible tour time is the buyer’s starting choice.'],
      ['One request at a time','Buyers must wait for an answer to their current tour request before sending another.'],
      ['Practice tours only','A successful tour request in the demonstration sends no notification and makes no real appointment.'],
      ['Tour confirmation details','When a buyer’s tour request is accepted, the confirmation includes the listing number and the hours of notice.'],
      ['Retrying a tour request','If the brokerage cannot be reached, buyers are invited to try again and can resubmit their request.']
    ]
  },
  legacy: {
    title:'Classic retirement', action:'Follow a Classic bookmark', team:'Platform', source:'retirement', related:['source','list','tour'],
    description:'Remove Classic from the menu while keeping old bookmarks and partner access available.',
    prior:'End Classic access for buyers and partners when the menu item disappears.',
    reason:'Buyers still use bookmarks and partners still rely on Classic for their listings.',
    rules:[
      ['Classic bookmarks still work','Buyers can still open an old Classic bookmark after Classic disappears from the menu.'],
      ['Classic listings for partners','Partners using Classic continue to receive the same reviewed listings as buyers on the current site.'],
      ['Classic in the main menu','Buyers no longer see Classic in the public menu.'],
      ['Search filters for Classic partners','Partners can use the current search filters through Classic without switching to a new address.'],
      ['Property details from Classic','A buyer who selects a Classic listing reaches the current details for that same listing number.'],
      ['One inventory for Classic','Classic draws from the same reviewed catalog as the current market. The brokerage maintains no separate inventory for Classic.'],
      ['Tours from Classic','Buyers arriving through Classic request private tours on the same terms as all other buyers.'],
      ['What a menu change allows','Removing Classic from the menu gives no permission to delete listings or end access for buyers or partners.'],
      ['Classic retirement review','On July 1, 2026, the brokerage will review who still uses Classic. The page stays open after that date unless the owner decides otherwise.'],
      ['Who can end Classic access','Ending access to Classic for buyers or partners requires a separate owner decision and an explicit replacement plan.']
    ]
  }
};

// The brokerage's shared vocabulary. Each entry becomes a term record in both products.
// "Avoid" lists words the team agreed to retire, so the guide reports where they remain.
export const glossary = {
  listing:{title:'Listing',area:'Listing operations',aliases:['home','property'],code:['home','listing'],
    definition:'One property offered for sale, shown once in search and on its own detail page.'},
  'listing-id':{title:'Listing ID',area:'Listing operations',aliases:['listing number','listing key'],code:['id'],broader:'listing',
    definition:'A listing number starts with H followed by three digits, such as H007.'},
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
    definition:'The former listings page that buyers can still open from old bookmarks.'}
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
