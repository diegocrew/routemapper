# Route Mapper

A world map for planning multi-modal cargo freight routes — ships, cargo
planes, freight rail, and trucks — between capitals, major cities, seaports,
airports, and rail hubs.

Pick an origin and destination, set constraints (which transport modes are
allowed, cargo class and handling), and the app computes ranked route options
(cheapest, fastest, most direct, and optionally safest) across a multi-modal
graph, entirely client-side. Mandatory waypoints can be added from the map or
the Add Via picker. The departure date controls forecast filtering and seasonal
closures; shipment weight scales cost and excludes aircraft above 120 tonnes.

Cargo has two classes, Civilian and Military, with combinable handling flags:
hazmat excludes air, perishables exclude sea, and protected transport requests
a safer option automatically when it improves on the base routes. Both classes
receive security scores. On phones, the map stays above a scrollable control
panel; the legend and attribution can be expanded when needed.

Routing runs over ~1,600 real places on a real map (MapLibre GL JS, isometric
tilt, not a hand-drawn game board), and the graph is shaped by conditions rather
than distance alone: live natural hazards, armed conflict, restricted airspace,
canal tolls, closed borders, seasonal ice, and the break of gauge where 1520 mm
track meets 1435 mm. Four scheduled workflows refresh hazards, conflict, prices and
corridor conditions at different cadences.

What it is not is a freight quote. Real pricing and schedule data aren't
publicly available, so costs come from a tuned per-mode model rather than a
carrier — see [Data & cost model](#data--cost-model) and
[Known limitations](#known-limitations).

## Stack

- Vite + React + TypeScript
- [MapLibre GL JS](https://maplibre.org/) for the map, using CARTO's free
  [dark-matter basemap](https://github.com/CartoDB/basemap-styles) (no API
  key required), with shaded relief from the free
  [Tilezen Joerd](https://github.com/tilezen/joerd) terrain tiles
- Pure-TypeScript routing engine (`src/engine/`) — a layered multi-modal
  graph (Dijkstra), independently unit-tested with [Vitest](https://vitest.dev/)
- No backend: the graph is built in-browser from static JSON committed in
  the repo

## Development

Requires Node.js 20.19+ on the 20.x line, or 22.12+ on newer lines. CI uses
Node.js 22. Use one environment consistently for installation and execution:
native Windows and WSL need different native dependency binaries.

```bash
npm ci
npm run dev       # start the dev server (http://localhost:5173/routemapper/)
npm test          # routing engine and mocked feed tests
npm run lint      # application/tools lint, warnings fail the check
npm run build     # data/sea-route validation + type-check + production build
npx playwright install --with-deps chromium
npm run test:e2e  # production browser tests; run build first
```

The dev and preview servers only ever listen on this machine: `vite.config.ts`
refuses to start them with `--host`. A dev server runs code with your own rights,
and exposed ones were attacked through CVE-2026-140097 in December 2026. Keep
Vite at 8.4.4 or later, and run `npm audit` after changing dependencies; pull
requests fail on any high or critical advisory.

Browser tests start and stop their own preview server on port 4174. They cover
desktop and mobile map rendering, zoom, route selection, dates, waypoints,
swap and clear. Basemap/terrain requests require internet access. Screenshots,
startup timing JSON and failure traces are written to ignored `test-results/`
and `playwright-report/` directories. PR CI runs these checks and keeps browser
artifacts for seven days.

Installation synchronizes the MapLibre worker and shared module from the
installed package into `public/`; keep those generated files with dependency
updates. The two bundled vendor files are excluded from lint, not app code.

Sea edges include committed water-following polylines. After adding or changing
a sea edge, install [uv](https://docs.astral.sh/uv/) and regenerate them:

```bash
npm run generate:sea-routes      # ocean lanes, via searoute; rebuilds seaEdges.json
npm run generate:inland-routes   # river/canal legs, routed on real waterways
npm run generate:rail-routes     # keeps rail off open water
npm run generate:truck-edges     # rebuild after changing nodes.json
npm run generate:edge-zones      # re-tag legs after changing zones.json
npm run generate:airspace        # re-tag air legs after changing airspace.json or nodes
npm run retag:hazards            # re-tag hazard crossings after nodes/edges change
npm run retag:conflict           # the same, for the conflict zones
npm run fetch:border-status      # live border waits and reported closures
npm run fetch:conditions         # chokepoints, port activity, rivers, ice
npm run fetch:market             # freight and fuel prices
npm run fetch:cables             # undersea cable map layer (by hand, once a year)
npm run fetch:cyber              # merge public cyber news into the city archive
npm run check:sea-routes
npm run audit:geography          # report any leg crossing the wrong medium
npm run check:geography          # fail only on legs newly wrong or worse than the reviewed list
                                 # (tools/geographyBaseline.json; audit:geography -- --update-baseline)
```

The generators download Natural Earth coastline, river and lake vectors into
`node_modules/.cache/` on first run; nothing geographic is bundled into the
browser build. The sea-route generator runs `searoute` in an isolated Python
environment. Curated `via` points are preserved for inland rivers and canals
that are not covered by the ocean network.

Changing `nodes.json` means re-running `generate:sea-routes` as well as
`generate:truck-edges`: both files are keyed on node ids and both pick each
node's nearest neighbours.

> Note: `vite.config.ts` sets `base: '/routemapper/'` to match this repo's
> GitHub Pages URL. If you fork this under a different repo name, update
> that base path (or set it to `/` for a custom domain / user/org page).

## Project structure

```
src/
  data/            nodes.json, edges.json (hand-curated), costs.config.json,
                   railGauge.json, airspace.json, restrictions.json,
                   seaEdges.json / truckEdges.json / airEdgeZones.json (generated)
  engine/          graph construction, Dijkstra pathfinder, cost model, tests
  map/             MapLibre map view + per-mode line/marker styling
  ui/              control panel, node picker, route results list
```

## Data & cost model

- **Nodes** (`src/data/nodes.json`): ~490 real-world places — capitals,
  major cities, seaports, airports, rail freight hubs and headline military
  sites — one node per physical place (a city that's also a major port carries
  both roles).
- **Military installations** (`src/data/militaryBases.json`): ~1,100 more,
  imported from Wikidata by `npm run fetch:military-bases` and merged with
  `nodes.json` wherever nodes are read. Scope matches
  [Lists of military installations](https://en.wikipedia.org/wiki/Lists_of_military_installations):
  the "military base" subclass tree, still active, with coordinates and an
  English Wikipedia article — that last filter is the notability line, and
  keeps this to the installations those lists cover rather than every tagged
  barracks. On top of that a node has to be somewhere freight could plausibly
  move through, which drops roughly 40% of the raw import: barracks,
  cantonments, radar and listening stations, "stone frigate" shore
  establishments, academies and heritage sites have no berth or apron, and
  airfields must show evidence of a real runway (an ICAO/IATA code or a mapped
  runway) rather than just having kept an air-station name. Without that
  filter the UK alone contributed 470 nodes, most of them drill halls.
  Each survivor is then checked against its Wikipedia article
  (`tools/lib/baseStatus.mjs`), because Wikidata rarely records that a base has
  closed. One described as former, in the past tense or as a civil airfield is
  dropped, which removed about 600: flying clubs on old RAF fields, Georgian
  dockyards, and most US camps of the Vietnam war.
  All are `kind: "military"`, so civilian cargo cannot route to them.
  Re-running the import means re-running `generate:truck-edges`,
  `generate:edge-zones` and `retag:hazards`.
- **Edges** (`src/data/edges.json`): hand-curated trunk sea/air/rail routes
  covering major global trade lanes, plus the river and canal corridors. Not
  exhaustive: the sea network is filled in around these by `seaEdges.json`,
  but the rail network is only what is curated here.
- **Sea legs** (`src/data/seaEdges.json`) fill in around those trunk lanes,
  generated offline by `npm run generate:sea-routes`: each port's `sea.maxNeighbors`
  nearest other ports, every pair routed through `searoute` so the leg follows
  real water. The curated lanes on their own averaged 2.5 per port, which left
  the network hop-starved — a ship would sail past its actual port of call
  because the next port over happened to be the one with a curated onward link.
  A pair already in `edges.json` is never generated, so hand-drawn corridors
  win. Two things are dropped: a port whose end snaps onto searoute's network
  more than 75 km away isn't on that network at all (Vienna, Memphis and
  Asunción are river cities, and their legs stay curated), and a pair whose sea
  route runs over 3x its straight line is a neighbour on paper only — the far
  side of an isthmus, reached by chaining hops instead.
- **Truck legs** (`src/data/truckEdges.json`) are generated offline by
  `npm run generate:truck-edges`: a pair only becomes a road leg if both hubs
  sit on the same landmass and an overland path exists within road range, and
  legs whose straight line would cut across water carry a routed land corridor.
  Re-run it after editing `nodes.json`. Only each node's nearest handful of
  in-range neighbours are pathfound, since anything further can't survive the
  `maxNeighbors` cut anyway — without that cap the thousands of imported
  installations turn this into hours of A*.
- **Air legs** are built at runtime. The curated network is a full mesh (cargo
  aircraft aren't confined to lanes, so any curated node can fly direct to any
  other), while imported installations attach as spokes to their three nearest
  curated hubs. A full mesh over every node would be millions of edges rebuilt
  on every graph build, and "fly to the nearest air hub, then onward" is the
  more honest model for a remote barracks anyway.
- **Costs** (`src/data/costs.config.json`): since real freight pricing and
  schedules aren't freely available, routes are ranked using configurable
  per-mode constants (`€/km`, `km/h`, per-hub loading overhead). Tune these
  to make the model more realistic without touching engine code.
- **Market rates** (`src/data/marketRates.json`, `market` in
  `costs.config.json`): the flat `€/km` rates describe the average 2026 market
  and are moved to this week's. Sea follows the China Containerized Freight Index
  in full; trucks, rail and aircraft follow diesel or jet fuel for the fuel share
  of their cost only. Factors are capped at 0.6–2.5, handling fees and tolls are
  untouched, and a price older than 45 days is ignored, which falls back to the
  flat rate. It is still a model, not a quote.

  The model works in euros, litres and metric units throughout. The panel's
  Settings switch what is *shown* to US dollars (at the latest weekly ECB rate)
  or to miles, US gallons and US tons (2,000 lb); the two are independent, the
  default is EUR and metric, and the choice is remembered in the browser. Routes
  are the same either way. Official navigational warnings are never converted. Container freight is sold in
  dollars, so the sea rate also follows the ECB's euro reference rate. Fuel is
  published in dollars per gallon and converted when fetched.

  | 2026 assumption | Value | Basis |
  | --- | --- | --- |
  | CCFI | 1,564 points | Mean of Shanghai Shipping Exchange monthly averages; October interpolated, December to the 18th |
  | Exchange rate | $1.148 per € | ECB daily reference rate, mean to 18 December |
  | Diesel | €1.20/L | EIA US retail, mean of 50 weeks to 14 December |
  | Jet fuel | €0.81/L | EIA US Gulf Coast spot, mean to 15 December |
  | Truck fuel share | 27% | ATRI 2025 operating cost (€1.00/km plus €0.26/km fuel), fuel scaled to 2026 diesel |
  | Truck rate | €0.92/km base, €1.6–1.8 effective | Upply/Ti/IRU European benchmark, Q3 2026: €1.36–2.74 contract by lane |
  | Rail rate | €0.195/km base, ~€0.32 effective | ERAI, $3,891 per FEU over Dostyk–Brest, halved to one 20 t unit |
  | Air rate | €7.20/km base | Global average about $3.05/kg in 2026 (Xeneta, WorldACD: $2.58 in February to $3.50 in November) |
  | Rail fuel share | 24% | Union Pacific, Q3 2026: fuel against total operating expense |
  | Air fuel share | 32% | IATA, December 2026 outlook (31.9%) |
- **Hub efficiency**: the flat per-mode hub overhead is scaled per node by its
  economic score, so clearing cargo through a weak port costs noticeably more
  time (and somewhat more money) than through an efficient one.
- **Indices** (`src/data/indices.json`): 0-100 economic and security scores per
  country, with per-city economic bonuses and per-node security overrides for
  places that differ from their country as a whole.
- **Zones** (`src/data/zones.json`): chokepoints and risk corridors
  (Bab-el-Mandeb, Hormuz, Malacca, the Black Sea, the Sahel…) as polygons with
  their own security score, a war-risk surcharge charged per km actually spent
  inside, and a flat transit toll for the canals. Legs are tagged with the zones
  they cross — and how far into each — by `npm run generate:edge-zones`, so no
  polygon tests run in the browser. Zones marked `military-only` are closed to
  civilian cargo entirely, both the legs crossing them and the nodes inside them.
  Canal tolls are per container (Suez ~€39, Panama ~€74), scaled to match the
  per-container basis of the `€/km` rates.
- **Restrictions** (`src/data/restrictions.json`): closed land borders, haulier
  bans and airspace closures, matched on the countries at each end of a leg for
  the listed modes. `pairsWith` makes a rule one-sided — the EU haulier ban
  applies between the EU states and Russia/Belarus, not within either group.
- **Track gauge** (`src/data/railGauge.json`): a rail leg between two
  incompatible networks isn't just a border crossing — a 1520 mm wagon cannot
  run on 1435 mm rail, so every container is craned across at Brest, Khorgos,
  Erenhot or Irun before the train goes on. Legs that cross one pay
  `rail.breakOfGauge*` from `costs.config.json` on top of the distance, and say
  where. Gauge is per country with per-node overrides for dual-gauge railheads;
  `interoperable` keeps 1520 and 1524 mm as one network, since Finnish and
  Russian wagons run through and comparing the numbers alone would invent a
  transshipment that never happens.
- **Restricted airspace** (`src/data/airspace.json`): overflight bans used to be
  matched on the countries at the ends of a flight, which got the common cases
  wrong both ways — Helsinki–Tokyo was banned outright though neither end is
  Russia, and Dubai–Tokyo was scored as if it never went near Siberia. Now the
  geometry decides: `npm run generate:airspace` samples every air leg's great
  circle against country outlines and commits the crossings to
  `airEdgeZones.json`. A closure lengthens the flight rather than cancelling it,
  since aircraft route around, and a reciprocal ban only bites when both ends
  are on its list — a lane with one unbanned end still has an operator who flies
  it straight.
- **Live border conditions** (`src/data/borderStatus.json`): fetched by
  `npm run fetch:border-status` from CBP's commercial wait times (keyless, and
  measured rather than inferred, but only US–Canada and US–Mexico) and from
  ReliefWeb reporting for the rest, which needs a free approved appname in
  `RELIEFWEB_APPNAME`. Unlike `restrictions.json`, nothing fetched here can
  close a border: a feed reports a crossing shutting far more reliably than it
  reports one reopening, so letting one delete a corridor would reroute the
  world off a noisy news week and quietly keep it that way. These only add
  delay and a warning; closing a border stays a curated decision.
- **Cargo classes and handling** are configured in `costs.config.json`.
  Military cargo may use restricted military sites and bypasses political
  closures and overflight bans, but still receives security scores and pays
  modeled surcharges. Seasonal closures still apply. Handling flags combine
  mode exclusions; prices scale by shipment weight or API-supplied volume,
  with a minimum of one 20-tonne / 33 m3 pricing unit.

## Disruption monitor

Open **What changed?** to filter global reports by source, status, mode or
the last 24 hours. Select **Evidence** for the reporting window, source and
affected links. Click a hazard on the map, search the GeoNames town catalogue
or drop a pin anywhere. The 100 km search includes hazard footprints that
reach into the area. Nearby hubs are straight-line distances, not evidence
that a road is passable. The map is for strategic planning, not navigation.

- The open page checks USGS and EMSC earthquakes (M5.5+) and GDACS Orange/Red
  floods, wildfires, eruptions and cyclones directly every three minutes. Other observations
  come from the latest deployed snapshot on the schedules below. Polling
  does not make an upstream feed more current. Check **Hazard feeds** for
  last successful reads. Failed requests keep the last data with a warning.
- **Watch** an area, hub (30 km), or the selected route's exact links. Alerts
  for changed reports, expiries and explicit reopenings appear in this browser
  while open or at the next successful check. The last 50 alerts and the
  watches stay in local storage. No background push or account is required;
  events that start and end between checks can be missed.
- **Compare bypass** prices another path around exposed links under the same
  cargo, mode and waypoint constraints. It shows the difference from the
  selected route, not a guaranteed detour. Distance, hazard surcharges and
  delay estimates use the network snapshot loaded with the page. New reports
  are checked against the lane geometry immediately; reload after a deployment
  for updated model prices and tags.

### Early warnings: Asia–Europe pilot

In **What changed?**, select **Early warnings** and open **Evidence** to see
dated sources, counter-evidence, alternative explanations and the next check.
Signals contribute to watchlists and optional bypass comparisons. They **never**
close a route or change its price. A source outage is a coverage gap, not
evidence of a physical disruption.

- **Asia–Europe · Suez vs Cape** shows 12 weekly readings for Suez, the Cape,
  Bab el-Mandeb, Shanghai, Singapore, Rotterdam, Antwerp, Hamburg and Cape Town.
  Each seven-day mean is compared with weekday medians from the previous eight
  weeks and from weeks 48–56 back. Each weekday needs six reference values;
  all seven current days are required. The count must move in the same
  direction by at least 25% and three times the estimated counting noise
  against both references, each averaging at least three vessels/day.
  These are screening thresholds, not statistical confidence levels.
- A drop paired with a rise at Suez/Cape or Rotterdam/Antwerp in the **same**
  published week is a possible diversion. Both directions are combined.
  PortWatch counts container vessel calls and chokepoint transits, not
  individual cargo movements or separate arrivals/departures. Weeks over
  21 days old cannot trigger a warning. A week predating an advisory is
  background only. Holidays and seasonal service changes need operator review.
- US-bound CBP commercial queues need four prior observations in the same
  six-hour UTC slot and weekday. The wait must reach 60 minutes, twice its
  median and at least 30 minutes above it. Pending observations, unavailable
  lanes and closures are not zero waits. A queue at a crossing is not evidence
  of a closure or diversion across the entire border.
- English and Dutch notices are matched with explicit service, facility and
  language rules, not full translations. The collector extracts dates, cargo
  and direction when stated. National advisories are labelled as such.
  A publisher and its repeated links count once per matching advisory group;
  contrary restoration notices are retained. Independent provenance across
  different URLs cannot be guaranteed. Check the linked original.
- **Warning outcomes** records confirmations and false alarms locally in
  this browser. Lead time is confirmation minus first detection, not the
  publication date. Negative means late. Pending and ended warnings are not
  automatically scored; the mean uses confirmed cases only.

`npm run fetch:signals` runs alongside hazard refreshes every six hours;
pilot traffic is fetched at most once per UTC day unless explicitly requested
with `npm run fetch:signals -- --refresh-flows`. The collector stores derived
facts and correction history in `tools/history/signals.json`, not full articles.
It retains crossing observations for 70 days, operator facts for 90 days,
port and corridor summaries for 400 days, and ended episodes for a year.
`public/signals.json` is the smaller browser snapshot. The browser's polling
interval is not the upstream refresh frequency. Review storage and commercial
display rights with each publisher before commercial use.

### Publishing a closure or reopening

`public/operations.json` is an append-only list of reviewed operator or
authority bulletins, initially empty. Never enter an observation or news
headline as a confirmed closure. Example format only:

```json
{
  "id": "example-closure-1", "label": "Example terminal suspension",
  "source": "Example port authority", "url": "https://example.org/bulletin",
  "target": "node", "key": "rotterdam", "mode": "sea", "status": "closed",
  "verifiedAt": "2026-01-01T08:00:00Z", "effectiveAt": "2026-01-01T09:00:00Z",
  "expiresAt": "2026-01-01T15:00:00Z"
}
```

Use a node ID, `zone` ID, `leg` (two node IDs) or `border` (two country
names). Sort pairs alphabetically and join with `|`, e.g. `Canada|United States`.
Each record covers one mode, both directions. Use `border` only for a whole
border, not a local crossing. Append updates with the same ID, target, key
and mode, new dates and evidence. Run `npm test` before publishing.
Only `closed` excludes matching links at planning time (now or the selected
future departure); `disrupted` warns, `reopened` ends that incident's block.
Expiry means **unverified**, never reopened. The browser retains reviewed
history across missing responses. Independent standing rules still apply.
The browser does not authenticate the contents of a source URL: the publisher
is responsible for checking it.

`npm run dev` and `npm run build` generate the town catalogue and monitor
snapshot from installed `all-the-cities` and the local data files. Restart
the dev server after refreshing these files.

## Live data pipelines

Four scheduled workflows, split by how fast their data actually moves. Hazard
and conflict zones use separate files so one pipeline cannot erase the other's
data. Corridor conditions have their own measured overlay.

| Workflow | Cadence | Writes | Why that cadence |
| --- | --- | --- | --- |
| `hazards.yml` | every 6 h | `hazardZones.json`, `hazardEdgeZones.json`, `hazardHistory.json`, `feedStatus.json`, `borderStatus.json`, `countryRisk.json`, signal history and `public/signals.json` | A cyclone track is stale within hours |
| `conflict.yml` | daily, 03:30 UTC | `conflictZones.json`, `conflictEdgeZones.json` | UCDP publishes monthly, ~4 weeks in arrears — daily already outpaces it thirty-fold |
| `conditions.yml` | daily, 05:15 UTC | `zoneConditions.json`, `chokepoints.json`, `portActivity.json` | Sits between its sources: PortWatch republishes weekly, river gauges every 15 minutes |
| `market.yml` | Saturdays, 07:15 UTC | `marketRates.json` | Freight and fuel prices are weekly; CCFI comes out on Fridays |

The daily runs are offset from the six-hourly one (00/06/12/18 UTC). A shared
`data-refresh` concurrency group serializes writers even for delayed or manual
runs; each rebases before pushing. Downstream `engine/zones.ts`
merges both zone lists and both leg-tag maps, per leg rather than per file, so a
road crossing both a wildfire and a front keeps both tags.

## Intelligence coverage

**Intelligence coverage** lists the 21 NAVAREAs, monitored chokepoints,
country-level sources for modelled hubs and the feeds behind each hazard.
Current means a recent successful collection, not an all-clear. Partial
includes limited coastal-only coverage. Unavailable means an expected feed
failed or expired; unmonitored means no feed is configured. Conflicting
independent closed/reopened bulletins about the same incident exclude the
link until resolved. Route cards use chokepoint associations, not a complete
track intersection with NAVAREA boundaries. EASA advisories are not NOTAMs.

`npm run fetch:hazards -- --coverage` refreshes earthquake sources, maritime
navigation warnings and the EASA check, then rebuilds the leg tags. It leaves
other source timestamps and aggregate history alone. The regular scheduled
run covers all sources. Serving the map does not require NGA availability.

The collectors filter routine aids and rig lists, check dates and use compact
warning footprints only. Spain's Spanish-language index is used instead of
the outdated English copy. Known regional advisories without geometry are
shown as area-only, without drawing a guessed circle or adding a surcharge.
Canadian timestamps refer to weekly in-force confirmation. French S-124
exchange sets with missing items show partial coverage. Retransmissions
sharing a NAVAREA, year and serial are counted once. Web lists and modelled
areas **do not replace official maritime safety broadcasts**.

## Hazard zones (live monitoring)

`.github/workflows/hazards.yml` runs `npm run fetch:hazards`
(`tools/fetchHazards.mjs`) four times a day and commits
`src/data/hazardZones.json` / `src/data/hazardEdgeZones.json`. Sources:

| Source | Events | Key |
| --- | --- | --- |
| USGS, EMSC | Earthquakes, magnitude ≥5.5, 7-day window; merge origins within 30 s and 50 km | none |
| GDACS | Tropical cyclones, floods, wildfires and volcanic eruptions at Orange/Red alert | none |
| NOAA NHC | Active named storms in the Atlantic and eastern Pacific + a dead-reckoned +24/48/72 h track | none |
| JTWC | Cyclones everywhere else, with the centre's own 24/48/72 h forecast positions; replaces GDACS's report of the same storm | none |
| US tsunami warning centres | Tsunami warnings, watches and advisories for the Pacific, the American coasts and the Caribbean | none |
| NGA | NAVAREA broadcast warnings (firing areas, exercises, wrecks, piracy) | none |
| UKHO, SHOM PING, Spanish IHM, Canadian Coast Guard, Kystverket | NAVAREAs I, II, III, XVII, XVIII, XIX plus selected UK and French coastal series | none |
| NASA FIRMS | Wildfire hotspots from NOAA-21/NOAA-20 VIIRS, last 4 days, clustered | `NASA` secret |
| NOAA AWC | Volcanic-ash SIGMETs (the VAACs' advisories, as polygons) — air legs | none |
| GPSJam | GNSS jamming/spoofing from ADS-B, previous day, clustered — sea legs | none |
| NOAA NWS | US severe-weather (blizzard, ice, wind, tornado) and flood warnings | none |
| WMO SWIC | Severe/Extreme official warnings from ~150 national weather services outside the US; US polygons as fallback when NWS is unavailable. Warnings with only area codes are skipped. | none |

| UKMTO | Attacks on and boardings of merchant ships, last 30 days, clustered — sea legs | none |

Every source carries a sanity check that tells "nothing happening" apart from
"nothing arriving": a whole-planet satellite window with zero fire detections,
a SIGMET list with no hazards of any kind, or a stale GPSJam manifest is a
failed fetch, not a quiet day. That rule exists because FIRMS reported `ok`
with zero fires for a month after Suomi-NPP was retired. A failure keeps its
reason in `feedStatus.json` (`error`), and the map legend shows **FAIL** in
place of a zero whenever any feed behind that hazard type cannot vouch for it —
a zero is only shown when every feed answered. A count above zero gets a ⚠ when
one of its feeds failed or was only partly read, since it may be too low.

The same run also checks hand-curated data against an authoritative list:
`feedStatus.json`'s `checks` compares the EASA Conflict Zone Information
Bulletins against the `czib` ids cited in `airspace.json`, and reports `drift`
when a bulletin is issued or withdrawn that the file doesn't reflect.

Each becomes a temporary `access: "hazard"` zone, and the legs crossing it are
tagged. A successful response replaces only that source's previous observations;
a successful empty response clears them. A failed fetch, malformed response, or
missing FIRMS key retains that source's last-known zones for at most 24 hours
after its last successful refresh, never beyond an existing forecast expiry.
Repeated failures do not extend retention. JTWC publishes one bulletin per storm,
so one that cannot be read costs only that storm: its last-known zones are kept
under the same limit, the other storms refresh, and the source reports
`partial`. Its formation alerts, for disturbances that are not cyclones yet, are
skipped. Undated legacy data cannot be retained
without a known successful refresh; migration falls back to `detectedAt`.

New non-forecast observations receive a 24-hour validity window. Forecasts keep
their published windows. `feedStatus.json` records per-source last-success times
and current/partial/stale/unavailable status; the panel also checks expiry against the
current clock. Missing coverage is unavailable, not evidence of safe conditions.
Freshness starts as unverified until the first run of the updated pipeline.
A feed with no successful refresh for three days gets a GitHub issue, opened by
the hazards workflow and closed when the feed is back
(`tools/reportOutages.mjs`).
This status covers the hazard sources in the table above, not conflict,
border, country-risk or corridor-condition freshness.

Sources looked at and **not** added, so nobody re-investigates from scratch:
US MARAD maritime-security advisories refuse automated clients (a 403), and so
does UKMTO's own site, whose reports are read instead from the documented API of
the [Strait of Hormuz Ship Monitor](https://hormuz.data-tracking.net/api-docs); MeteoAlarm (and so most EU services inside WMO SWIC) identifies warning areas only by
EMMA code, with the geometry in a separate ~22 MB file; and there is no
structured feed of port strikes. The Joint War Committee publishes its listed
areas only as circulars, so they are transcribed by hand into `zones.json`.

Conflict is the one source that is neither weather nor geology, and it behaves
differently: a war does not age out of an upstream window the way a storm track
or a hotspot does. The query window is what stands in for expiry — an area with
no reported violence in it stops producing a zone.

The separate daily `conflict.yml` workflow runs `fetch:conflict` using the
`UCDP` secret. Its source is **UCDP**, whose API token is free on request. Three measured
facts shape the feed:

- Its stable release runs a **year** behind, so only the monthly *candidate*
  releases are usable. Those land about four weeks after the month they cover.
- A candidate release is an **increment**, not a rolling window: roughly one
  calendar month and ~1,800 events each. Several are unioned to cover the
  90-day window, deduplicated on event id, and their version strings are
  discovered rather than hardcoded because they move monthly.
- UCDP geocodes an event it cannot place to a region or country centroid,
  flagged in `where_prec`, and that is ~14% of a release. It is also where the
  aggregates hide — one row in the July 2026 file is 2,236 deaths at precision
  6, located simply at "Lebanon". Cluster that and the map grows a catastrophe
  in the middle of the country that no single incident supports. Events above
  precision 3 are dropped, leaving ~86%.

> **Why not ACLED?** It looks like the better source — weekly rather than
> monthly, and no four-week arrears — and it was wired up first. It isn't
> usable on a free account. A myACLED login authenticates and mints a valid
> token, but every data request returns `403 Access denied`, identically to an
> unauthenticated one. ACLED support confirmed the cause: free accounts sit on
> an "Open access level, which does not include API access", available only
> under a paid data licence. None of that is visible in their documentation,
> which describes no step beyond registering — so it is recorded here rather
> than left for the next person to rediscover.

This is a slowly-varying layer rather than a live one, which is the honest
framing: wars move on a scale of months, and a corridor that was dangerous in
June is a fair guide to August.

What a hazard does depends on what it actually stops:

| Hazard | Modes | Effect |
| --- | --- | --- |
| Earthquake | all | Exposure warning; check infrastructure status |
| Volcanic eruption | all | Exposure warning; check infrastructure status |
| Tsunami | sea | Surcharge + low security score, for 24 h after the bulletin |
| Tropical cyclone | sea | Surcharge + low security score — routed around when possible |
| Navigational warning | sea | Surcharge + low security score |
| Flood | truck, rail | Surcharge + low security score |
| Wildfire | truck, rail | Surcharge + low security score |
| Armed conflict | truck, rail, sea | Surcharge + low security score — the air side is airspace.json, not a circle |
| Volcanic ash | air | Heavy surcharge — flights route round the cloud |
| GPS jamming | sea | Small surcharge + lower security score; aircraft fly through it on inertial backup |
| Ship attack | sea | Surcharge + low security score; nearby reports merge into one zone so they are not charged repeatedly |
| Severe weather | truck, rail (sea for marine warnings) | Surcharge + low security score |

The closure/deterrent split matters: hard-blocking everything severed the
civilian network, because the global fire feed alone covers thousands of zones
at a time. Mode scoping is what makes the rest realistic — a cyclone should push
a ship off a lane without touching the road network behind the port, and a
wildfire should stop trucks and trains without surcharging aircraft overflying
it or ships passing tens of km offshore.

## Border conditions (live)

`npm run fetch:border-status` (`tools/fetchBorderStatus.mjs`) writes
`src/data/borderStatus.json` on the same schedule.

| Source | Signal | Key |
| --- | --- | --- |
| CBP border wait times | Measured commercial-vehicle queues, median across a border's open crossings | none |
| ReliefWeb | Reported disruption on a watchlist of borders, 21-day window | `RELIEFWEB_APPNAME` |

Neither queue data nor news headlines can close a border. Feeds report a
crossing shutting far more reliably than they report one reopening, so a feed
allowed to delete a corridor would reroute the world off a noisy news week and
then quietly keep it that way. Entries only ever add delay to a leg and a line
on the route card; standing restrictions live in `restrictions.json` and
time-limited closures in `operations.json`. `validate:data` fails the build on any generated delay
big enough to act like one.

CBP is the only genuinely measured source of the two, and it covers exactly the
US–Canada and US–Mexico borders — precision over reach. An empty file is the
normal state and the correct answer on an ordinary day; a queue only counts once
it exceeds half an hour, since queueing at a border is what borders do.

## Corridor conditions (live)

`npm run fetch:conditions` (`tools/fetchConditions.mjs`) writes
`src/data/zoneConditions.json`: how the corridors in `zones.json` are running
*now*, as against how they usually run.

| Source | Signal | Key |
| --- | --- | --- |
| [IMF PortWatch](https://portwatch.imf.org/) | Daily transits through 28 chokepoint zones, from the AIS signals of ~90,000 ships | none |
| [IMF PortWatch](https://portwatch.imf.org/) | Daily port calls at ~125 seaports, and ports named in active disruption events | none |
| [PEGELONLINE](https://pegelonline.wsv.de/) | Danube and Rhine gauge readings (Kaub included), classified against each gauge's own long-run statistics | none |
| [NSIDC MASIE](https://nsidc.org/data/g02186) | Daily sea-ice extent for the Baltic, the Northern Sea Route, Okhotsk, Bering, Hudson Bay and the Bohai, against the same date in past years — only *more ice than usual* slows a zone | none |
| [Panama Canal Authority](https://pancanal.com/) | Gatun Lake level, the leading indicator of Panama draft and transit restrictions (below ~25 m) | none |

When two sources describe one zone (PortWatch and Gatun Lake both speak to
Panama), the worse reading governs rather than multiplying — they measure the
same effect.

A zone's own definition is static — Suez charges its toll whether the canal is
running normally or at half rate, and `danube_low_water` knows only which months
the river is *usually* low. This is the measured overlay on top, and it can only
make crossing a zone slower: nothing here opens or closes a corridor, so a dead
feed costs accuracy rather than correctness. It multiplies with the seasonal
factor, so a low reading in a normally-low month is worse than either alone.

Two things worth knowing about how the chokepoint signal is read:

- **It compares a chokepoint against its own history**, not against other
  chokepoints — the last week's median transits against a two-year median. No
  cross-chokepoint calibration is implied, and a months-long diversion doesn't
  quietly become the new normal. (It was 180 days until December 2026, by which
  time Hormuz had fallen from 85 transits a day to 1 and half a year of closure
  *was* its baseline, so the strait read as merely quiet.)
- **"Below normal" is ambiguous, deliberately.** Panama in the 2023–24 drought
  was a capacity restriction and ships queued; Suez after 2023 is avoidance and
  ships went round the Cape. Throughput alone cannot tell those apart. Both are
  reasons to prefer another routing, so the model treats a chokepoint well below
  its own baseline as friction without claiming to know which kind.

**Ports** (`portActivity.json`) are compared with their own two-year mean. Below
70% or above 130% of it, and by more than day-to-day chance explains, cargo takes
longer to pass through: up to 2x when ships have stopped coming, up to 1.5x when
they are queueing. The wait is charged both on loading and on landing, but not to
a ship that only sails past.

**Corridor status.** The panel's Chokepoints list and the route cards show a
0–100 disruption score per chokepoint, combining missing traffic, live incidents
and standing threat, plus a war-risk tier read off the zone's security score and
180 days of daily transits. It is a summary to read and does not feed routing:
each of its inputs already prices a leg, and using it too would count them twice.

**Land crossings** (`landChokepoint` in `zones.json`: the Channel Tunnel,
Brenner, Khyber, Khorgos, Brest–Małaszewicze, Kapıkule, the Caucasus land bridge,
Sarakhs and Wagah) are listed beside the straits. Nobody publishes open traffic
counts for them, so their score rests on threat and live hazards within 50 km;
`closedBy` ties one to a border closure in `restrictions.json`.

**Not covered:** river ice, strikes, live airport closures, tsunamis in the
Indian Ocean (its warning centres publish no readable feed), and St. Lawrence ice
(MASIE only reports it merged with Baffin Bay).

A chokepoint whose baseline is under ten transits a day is skipped as too quiet
to read a ratio from — at three a day, one ship either way looks like a 33%
collapse.

The gauge side has a coverage caveat: PEGELONLINE is a German service, but
publishes upper-Danube gauges past the border — Korneuburg at Vienna and
Thebnerstrassl at Bratislava, which is the reach this project's Danube legs run
through. Downstream of Budapest there is no coverage, so a Hungarian or
Romanian low the upper river doesn't share will be missed.

## Country risk (sanctions & conflict)

`npm run fetch:country-risk` (`tools/fetchCountryRisk.mjs`) writes
`src/data/countryRisk.json`: a **bounded adjustment** applied on top of the
curated scores in `indices.json`. The curated numbers stay the source of truth
— live data only nudges them, within caps set in the tool, so a bad feed day
cannot rewrite the model. A hand-set `nodeSecurity` override is the final word
for that node and is never adjusted.

| Source | Signal | Cap |
| --- | --- | --- |
| OpenSanctions (CC BY-NC) | Sanctions programmes aimed at a country, weighted by designations | −18 security, −12 economic |
| GDELT 2.0 | Conflict-related coverage volume for a country, 7-day | −12 security |
| US State Department, Global Affairs Canada | Travel advisories, averaged; only "reconsider" and "do not travel" count | −10 security |

All are proxies, not verified measures, and all fail soft.

One trap worth recording: OpenSanctions' per-country **target counts** say where
sanctioned entities are *registered*, which ranks the United States, India and
Nigeria among the highest — an artefact of company registration, not risk.
Scoring on it produced a −23 penalty for the US. The **programme identifiers**
(`AU-RUSSIA`, `UN-SC1718`) instead name the country a regime is aimed *at*, and
that is what is used. The corrected output penalises Iran, Ukraine, Russia,
North Korea, Afghanistan, DR Congo, Iraq and Syria hardest.

Similarly, GDELT's `sourcecountry` is where an article was *published*, so
aggregating on it just ranks countries by the size of their English-language
press; the tool queries `locationcc:` per country instead, over a watchlist, so
attribution is by the location an article is *about*. GDELT rate-limits hard and
its endpoints are frequently unreachable — the collector gives up after three
consecutive failures and contributes nothing rather than stalling the job.

These adjustments affect both cargo classes' security scores and modeled hub
efficiency. Military cargo bypasses curated political border closures, not
security scoring.

Hazard zones are drawn on the map whether or not a route has been planned, and
can be hidden with the ⚠ button in the map's top-right control stack. Each kind
has its own colour. A 15–75 km footprint is sub-pixel at world zoom, so each
zone also gets a marker ring that fades out as you zoom in and the real circle
becomes readable; hovering either names the hazard.

Zones are stored as a centre point plus a radius rather than a sampled ring —
that is roughly a tenth of the JSON, and containment becomes one distance
check instead of a 24-point polygon scan. Both the app and the offline tagger
bin zones into a coarse lon/lat grid, so a lookup only tests nearby zones
instead of all of them.

The magnitude threshold, wildfire clustering distance/confidence, the
earthquake radius-by-magnitude table, the GDACS alert-level radius buckets and
the hazard surcharges are all approximations, flagged and kept as tunable
constants in the corresponding `tools/feeds/` modules, in the same spirit as this
repo's other hand-approximated geography (see below). GDACS's list endpoint
returns a centroid rather than a footprint, so cyclone and flood radii are
alert-level buckets, not the real affected area.

Setup required once per repo: add a `NASA` secret (a FIRMS `MAP_KEY`, free from
https://firms.modaps.eosdis.nasa.gov/api/map_key/) under Settings → Secrets →
Actions. Also add `UCDP` for the daily conflict job and `RELIEFWEB_APPNAME` for
reported border disruption. Repository policy must permit the workflows'
declared `contents: write` permission so refresh jobs can push their commits, and
`issues: write` for the hazards workflow's outage notices.
Successful refresh completion triggers `deploy.yml` through `workflow_run`;
bot pushes made with `GITHUB_TOKEN` do not themselves trigger push workflows.
FIRMS has no working keyless tier. Without its secret, other sources still
refresh, while wildfire coverage becomes stale or unavailable under the bounded
retention policy above.

## Cyber reports

Red triangles with a black masked figure show public cyberattack, outage-related attack and breach
reports for the last **7 days**. Choose 30 days, 1 year (365 days) or All
(the collected archive). Larger triangles mean more reported incidents. Click a triangle
and expand an incident to see all its article links. Switch off the layer to
select a route node underneath. These cities never enter the routing network.

**Legend → Cyber news sources → Country searches** lists four independent
publisher RSS searches for each of [249 ISO countries and territories plus
Kosovo](src/data/cyberCountries.json). CyberScoop and Industrial Cyber cover
government and critical infrastructure; SecurityWeek Data Breaches and The
Cyber Express cover businesses, banks and consumers. These are international
news searches, not official national bulletins. Sectors describe editorial
focus, not strict article filters. A search can be empty or mention a country
unrelated to the victim, so it never determines a marker's location.

`Refresh cyber reports` checks [additional RSS feeds](src/data/cyberSources.json)
and optional GDELT every six hours, plus a quarter of the country list per run
(one full pass daily). Requests are spaced per publisher; failures and skipped
searches are reported in the workflow logs. The source panel shows the
[latest scan](src/data/cyberStatus.json), recent feed volumes (before filtering),
unavailable feeds and how many candidate stories lacked location evidence.
These are scan totals, not archive counts. SecurityWeek and DataBreaches are
paged back up to six pages to cover the week when possible.
Manual runs and `npm run fetch:cyber`
check all countries; use `npm run fetch:cyber -- SK CZ` to limit country searches.
Dates use the latest publication time or GDELT sighting in each group, not
attack times. The collector keeps each URL and groups reports within 72 hours
by known organization or 48 hours by matching headline terms in the same city, ignoring
word order and common reporting verbs. Conflicting explicit attack types stay
separate. Expand a group for one headline and links to all source articles.
This estimate can combine separate incidents or split follow-up coverage.
An explicit location takes precedence over headquarters. For Fio banka reports
about Slovak customers, [the Slovak branch](https://www.fio.sk/kontakty) in
Bratislava is a location proxy, not a confirmed attack site.

Headline and RSS excerpt matching is an estimate, not confirmation of an attack or terrorism.
Reports about national government targets may use a labelled capital proxy.
Planned shutdowns and outages alone are not evidence of a cyberattack.
It uses contextual city mentions ([GeoNames](https://www.geonames.org/),
CC BY, via all-the-cities; mainly cities of 50,000+) or a small explicit
organization headquarters list in [the collector](tools/feeds/cyber.mjs).
Neither indicates the attacker's location or an exact affected site. Coverage
is incomplete: feeds, languages and search results are limited, and reports
without a city match or known headquarters are skipped.

## Undersea cables

The legend's "Undersea cables" switch shows or hides every cable and landing point
on TeleGeography's [Submarine Cable Map](https://www.submarinecablemap.com/), in
that map's own colours. Pointing at a cable names it and lists where it lands;
pointing at a landing point lists its cables. It is off by default and the data is
only downloaded when first switched on. Display only — routing ignores it.

`src/data/submarineCables.json` is a static snapshot. Refresh it about once a year
with `npm run fetch:cables` and commit the result; no workflow touches it. Routes
are drawn schematically by the source, not surveyed positions.

## Forecasting and history

A hazard can carry an `activeFrom`/`activeUntil` window, and a route request
carries a departure date. Two things follow:

- **Journey filtering.** A hazard whose window doesn't overlap
  `[departure, departure + 30 days]` is ignored for blocking, pricing, security
  ranking, zone labels and warnings.
- **Transit checking.** Each hazard's window is compared with the whole leg that
  crosses it, loading included, and the route card says one of four things:
  possible exposure during transit; forecast begins after passage; forecast ends
  before arrival; or conditions uncertain at arrival.

The last two differ because `activeUntil` means two things. For a storm track or
an official warning with an end time it is a forecast, and the zone carries
`endsByForecast: true`. For everything else it is only how long the observation
may be trusted: a day-old wildfire is not out. A window cut short by an outage
loses the mark, and a zone without it is never described as cleared.

These messages do not change the route. Prices, blocking and security count every
hazard in the 30-day window, because the feeds cannot say whether most hazards
will be over by a given day, and leaving them out would understate the risk.

Storm forecast steps come from NHC's published movement vector run forward by
dead reckoning, with the radius widening by lead time to stand in for track
uncertainty. This is *not* NHC's official forecast cone (that is a shapefile
encoding real uncertainty); it is an approximation, flagged `forecast: true` on
the zone.

`src/data/hazardHistory.json` keeps one compact row per pipeline run — counts
by kind plus the non-wildfire events — capped at ~a year of the 4-a-day
schedule. The live files are overwritten wholesale on every run, so without
this the past is simply gone; with it, a season of rows is enough to answer
"how often is this corridor disrupted in August".

## PHORA

A separate page at `/routemapper/phora/` that prices truck jobs for small
hauliers and compares warehouse sites. The interface is English only, with
EUR, CZK and PLN supported. It
lives here for now and will move to a private repository, so `src/phora/`
imports nothing from the rest of the app and uses none of the map's cost model.

- **Quote:** a walk-away price, a target price, and what each is made of. An
  unknown cost makes the quote incomplete; it is never counted as 0.
- **Trips:** compares a finished trip with its frozen quote and suggests a
  correction after 5 trips on a lane, for a customer or with a vehicle.
- **Compare sites:** rent plus transport from a CSV of lanes, with break-even
  points. It names no winner while data is missing or the result is too close.
- **Data:** everything stays in the browser (IndexedDB), with a backup file.
  Restore validates the backup before replacing existing records in one transaction.
  Quotes and comparisons export to Excel with live formulas.

It works offline after the first visit. `npm run fetch:haulage` refreshes its
diesel prices and exchange rates (`src/phora/data/rates.json`), weekly in CI.

## Data sources & attribution

Every upstream this project draws on, and the terms it comes under. Two of these
are licences rather than courtesies: **UCDP** is CC-BY and **OpenSanctions** is
CC BY-NC, and crediting them is a condition of using their data. Commercial use
of OpenSanctions also needs its [data licence](https://www.opensanctions.org/licensing/). The
same list is shown in the app itself, in the map's attribution control
(`src/map/attribution.ts`), and anything added under `tools/feeds/` belongs in
both places.

| Source | What it provides | Terms |
| --- | --- | --- |
| [Natural Earth](https://www.naturalearthdata.com/) | Coastlines, rivers, lakes and country outlines — used offline to route legs and tag airspace; not bundled | Public domain |
| [searoute](https://github.com/genthalili/searoute-py) | Water-following geometry for every sea lane | Apache-2.0 |
| [Wikidata](https://www.wikidata.org/) | The imported military installations | CC0 |
| [USGS](https://earthquake.usgs.gov/) | Earthquakes | Public domain |
| [EMSC](https://www.seismicportal.eu/) | Earthquake origins | Credit EMSC and contributing agencies; check reuse terms |
| [UKHO](https://msi.admiralty.co.uk/RadioNavigationalWarnings), [SHOM PING](https://portail.ping-info-nautique.fr/static/s124-2-0), [IHM](https://armada.defensa.gob.es/ihm/Aplicaciones/Navareas/Index_Navareas_xml.html), [Canadian Coast Guard](https://nis.ccg-gcc.gc.ca/public/rest/messages/en/search-navareas), [Kystverket](https://kyvreports.kystverket.no/NavcoReport/navareaxixvarsler.aspx) | Derived warning references, categories and approximate positions | Publisher-specific terms; verify before redistribution or commercial use |
| [GeoNames](https://www.geonames.org/) via all-the-cities | Town search and report locations | CC BY |
| [Port of Rotterdam notices](https://pin.portofrotterdam.com/rss.xml), [Dutch port news](https://www.portofrotterdam.com/nl/rss.xml), [Dutch Customs](https://nh.douane.nl/rssfeeds/) | Service, capacity and customs notices | Publisher terms; linked facts only |
| [ProRail](https://www.prorail.nl/nieuws), [FNV Rail](https://www.fnv.nl/cao-sector/vervoer/spoor/cao-prorail/nieuws-prorail), [Network Rail](https://www.networkrailmediacentre.co.uk/feed/rss) | Rail works and industrial action signals | Publisher terms; linked facts only |
| [Unifeeder](https://www.unifeeder.com/news-and-insights/rss.xml), [Maersk](https://www.maersk.com/news) | Carrier advisories when reachable | Publisher terms; linked facts only |
| [GDACS](https://www.gdacs.org/) | Cyclones, floods, volcanic eruptions | Free use with attribution |
| [NOAA NHC](https://www.nhc.noaa.gov/) | Named storms and forecast tracks | Public domain |
| [JTWC](https://www.metoc.navy.mil/jtwc/jtwc.html) | Cyclone warnings outside NHC's area | Public domain |
| [US tsunami warning centres](https://www.tsunami.gov/) | Tsunami bulletins | Public domain |
| [Wikipedia](https://en.wikipedia.org/) | Read offline to tell working bases from closed ones; no text is stored | CC BY-SA 4.0 |
| [NGA](https://msi.nga.mil/) | NAVAREA broadcast warnings | Public domain |
| [NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/) | Wildfire hotspots | Free use with attribution |
| [NOAA AWC](https://aviationweather.gov/) | International SIGMETs — volcanic ash clouds | Public domain |
| [NOAA NWS](https://www.weather.gov/) | US severe-weather and flood warnings | Public domain |
| [WMO SWIC](https://severeweather.wmo.int/) | Official CAP warnings from ~150 national weather services | Free use with attribution |
| [GPSJam](https://gpsjam.org/) | Daily GNSS interference map from ADS-B | Free use with attribution |
| [EASA](https://www.easa.europa.eu/en/domains/air-operations/czibs) | Conflict Zone Information Bulletins, checked against `airspace.json` | Free use with attribution |
| [NSIDC / US NIC MASIE](https://nsidc.org/data/g02186) | Daily Arctic sea-ice extent by region | Free use with attribution |
| [Panama Canal Authority](https://pancanal.com/) | Gatun Lake daily level | Free use |
| [Joint War Committee](https://iua.co.uk/IUANew/UnderwritingItems/Committees/Joint_War_Committee_Risk_List.aspx) | Listed areas, transcribed by hand into `zones.json` war-risk zones | Published circulars |
| [UCDP](https://ucdp.uu.se/) | Georeferenced armed-conflict events | CC-BY 4.0 |
| [OpenSanctions](https://www.opensanctions.org/) | Sanctions programmes, folded into country risk | CC BY-NC 4.0; commercial use needs a licence |
| [GDELT](https://www.gdeltproject.org/) | Conflict coverage volume, folded into country risk | Free use |
| [IMF PortWatch](https://portwatch.imf.org/) | Chokepoint and port transit volumes, AIS-derived | Free use with attribution |
| [UKMTO](https://www.ukmto.org/) via [Hormuz Ship Monitor](https://hormuz.data-tracking.net/) | Ship attack and boarding reports | Open Government Licence v3.0 |
| [US State Department](https://travel.state.gov/) | Travel advisories, folded into country risk | Public domain |
| [Global Affairs Canada](https://travel.gc.ca/travelling/advisories) | Travel advisories, folded into country risk | Open Government Licence – Canada |
| [US EIA](https://www.eia.gov/) | Diesel and jet fuel prices | Public domain |
| [ECB](https://www.ecb.europa.eu/) | Euro reference exchange rates (USD, CZK, PLN) | Free use with attribution |
| [European Commission Weekly Oil Bulletin](https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en) | Diesel prices and VAT rates for PHORA | Reuse allowed with credit |
| [Shanghai Shipping Exchange](https://en.sse.net.cn/) | CCFI composite freight index | © SSE, all rights reserved; one published figure, credited |
| [TeleGeography](https://www.submarinecablemap.com/) | Undersea cables and landing points (`submarineCables.json`) | TeleGeography's own terms, separate from this repo's code |
| [PEGELONLINE](https://pegelonline.wsv.de/) | German and upper-Danube waterway gauge levels | Free use (WSV open data) |
| [US CBP](https://bwt.cbp.gov/) | Commercial border wait times | Public domain |
| [ReliefWeb](https://reliefweb.int/) | Reported border disruption, with an approved appname | Per OCHA's terms |
| [CARTO](https://github.com/CartoDB/basemap-styles) | Dark-matter basemap | Free, no key |
| [Tilezen Joerd](https://github.com/tilezen/joerd) | Terrain tiles for shaded relief | Various open, see their attribution |

Costs, indices and zone geometry are this project's own estimates, not sourced
data — see [Data & cost model](#data--cost-model).

## Deployment

`.github/workflows/deploy.yml` builds and deploys to GitHub Pages on every push
to `main`, on manual dispatch, and after successful completion of any of the
four refresh workflows on `main`. It checks out the latest `main`, including
the refresh commit, and runs lint, tests and the production build before publishing.
Failed refresh workflows do not trigger a deployment. In the repo's Settings →
Pages, set the source to **GitHub Actions** once, and pushes to `main` will
publish automatically.

`.github/workflows/ci.yml` validates pull requests with read-only permissions:
lint, unit tests, data validation, build, and desktop/mobile browser smoke tests.
Make its `check` job required in branch protection to enforce validation before
merge; that repository setting is not configured by these files.

## Startup measurements

The browser smoke test records first contentful paint, map-ready time, long
tasks and asset transfer sizes in `test-results/*/startup.json`. A local
production-build run on 2026-12-21 measured roughly 0.6 s first contentful paint,
1.9-2.4 s map readiness and 1.3-1.6 s total long-task time, with the longest task
around 0.4 s. Building the route engine took about 0.2 s of that (`engineMs`), so
most of the start-up work is the map's. This used headless Chromium in WSL with software WebGL and local
asset delivery. Mobile is viewport/touch emulation, not a throttled physical
phone. These are observations, not performance budgets or field measurements.

The main bundle was about 4.65 MB minified / 840 kB gzipped on 2026-12-21,
excluding worker files, the undersea cables (loaded on demand) and external map
tiles. It moves with every hazard refresh. `npm run check:bundle` fails pull
requests above 925 kB gzipped.

## Known limitations

**The cost model is synthetic.** No live freight pricing or schedule data is
publicly available, so routes are ranked on tuned per-mode constants. The
economic and security indices, the zone surcharges and the break-of-gauge
penalty are all curated estimates rather than sourced figures.

**Few hazards reach air legs.** Air legs are generated at runtime and there are
~119k of them, far too many to sample against thousands of moving hazard
circles, so only zones explicitly scoped to `air` — volcanic ash — are tagged
onto them, by rebuilding the mesh offline (`tools/lib/tagAirLegs.mjs`).
Restricted airspace is modelled via its own offline pass (`airEdgeZones.json`),
but a cyclone closing an airport or a wildfire under a flight path does not
affect air legs.

**The air network is a full mesh, O(n²).** ~490 curated hubs produce ~119k air
edges; 2,000 would produce ~2M, rebuilt on every graph build. Adding curated
nodes is cheap for every other mode and quadratic for this one. Imported
installations already avoid it by attaching as spokes; scaling the curated set
much further would need the same treatment.

**Conflict data runs about four weeks behind.** UCDP publishes monthly, in
arrears. That suits a layer describing where wars are — they move on a scale of
months — but it is not a live feed in the way the storm and earthquake ones are,
and ~14% of events are dropped as too imprecisely located to cluster honestly.

**Rail is only what is curated.** Sea and air are filled in from the node list;
rail is a hand-picked set of trunk routes, for the reasons in the section below.

**Truck legs don't follow real roads.** They use great-circle distance with a
detour factor. Drivability is checked against coastlines, so a road leg never
crosses open water, but it doesn't follow actual highways — and `maxLegKm` is a
straight-line cap rather than a drive time.

**A few inland waterway legs** (Dnipro, lower Yangtze, St. Lawrence, Mekong, Amazon) are
hand-curated approximations of the river course.

**The restricted-airspace list is hand-maintained** and dates fastest of
anything here — airspace opens and closes on a timescale of weeks. Driving it
from NOTAMs looks like the obvious fix and was investigated; it isn't. The FAA
NOTAM Search site is edge-blocked to anything but a browser, and its API is on a
separate developer portal behind per-application credentials. Even with those,
the fit is poor: FAA coverage is US-centric, while the closures that actually
bend legs here are issued by Russian, Libyan, Sudanese and Syrian authorities —
and a NOTAM is abbreviated prose, with no field that says "closed to Western
operators but open to Gulf ones", which is exactly what `airspace.json` encodes.
The realistic prize is a staleness watcher, not an automated file — and that
now exists: each zone modelling an EASA Conflict Zone Information Bulletin cites
it in `czib`, and every hazards run compares those against EASA's live list,
reporting drift in `feedStatus.json`. Pakistan is modelled as the whole country
although its bulletin covers only Baluchistan and Khyber Pakhtunkhwa, since the
tagger works from country outlines.

**Everything ships to the browser.** The size of the main JavaScript bundle is
under startup measurements above; map workers and external tiles come on top. Every data
layer adds to first load. Engine construction and map initialization also do
meaningful main-thread work.

**No accounts, saved routes, or mobile app.**

## TODO: a denser, less hop-starved rail network

Rail edges are still a small hand-picked set of trunk routes (see `edges.json`
above), so a route can be forced through an odd detour just because the curated
network happens to have an edge there and not somewhere more direct — a ship
continuing past its actual port of call because the next port over is the only
one with a good onward rail link, when a more sensible rail link from the first
port simply hasn't been curated yet.

The sea half of this is done: `seaEdges.json` now generates each port's nearest
few ports through `searoute` and lets Dijkstra chain hops for long hauls, which
took the maritime network from 2.5 lanes per port to 9.

Rail can't be done the same way. Unlike roads or open water, rail track is
fixed physical infrastructure with real gaps that have nothing to do with
distance (gauge breaks, no track across oceans, missing links), so a
proximity-based "K nearest rail hubs" generator would happily invent edges that
don't physically exist. Doing this properly needs a real rail network dataset —
OpenStreetMap's `railway=rail` ways via Overpass, or a regional extract — and
computing connectivity over the *actual* track graph, the way `searoute`
already gives the real water graph for sea.
