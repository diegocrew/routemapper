# Route Mapper expansion: global industrial location intelligence

**Strategy discussion · 23 December 2026 · For review, not a product specification**

The 15 sections below preserve the original proposal. The [review appendices](#review-appendices) extend it with a pilot, a worked investment decision, technical boundaries, validation tests and questions for independent reviewers.

Read the [current product description](./README.md) and [known limitations](./README.md#known-limitations) alongside this proposal. All example sites, scores, reports, costs and outcomes below are illustrative, not findings about actual locations. Prices are experiments, not evidence of demand. The proposed capabilities are not claims about what ships today.

---

I think you're heading in a much better direction now. And I agree with your concern about the future of traditional SaaS.

**The cost of producing software is collapsing. The cost of producing trustworthy, continuously maintained intelligence is not.**

That's where I would concentrate.

## 1. Why would anyone pay if they can vibe-code it themselves?

They wouldn't, if your product is just software.

A competent engineer with AI can already build:

- An invoice processing application.
- A fleet profitability calculator.
- A dashboard.
- A document management system.
- A route visualization tool.
- An internal AI assistant.

And it's only going to get easier.

However, there is a significant difference between building an application and operating an intelligence platform.

| Easily replicated | Difficult to replicate |
|---|---|
| Interactive map | Continuously maintained geographical datasets |
| Cost calculator | Accurate, region-specific transportation costs |
| AI-generated report | Verified, traceable underlying evidence |
| Weather API integration | Historical weather exposure for every location |
| Routing algorithm | Validated multimodal transportation network |
| Risk dashboard | Years of historical disruption observations |
| PDF export | Defensible investment recommendations |
| Connecting an API | Maintaining dozens of changing upstream sources |

An engineer can reproduce your interface in days.

Reproducing five years of historical observations, validated infrastructure data, normalized regional costs and continuously maintained intelligence is a completely different proposition.

That is the direction I would take Route Mapper.

**Don't build a SaaS company that happens to collect data. Build a data company that happens to provide software.**

gemini: [Architecture vs. Moat Loop] Arguing that proprietary, normalized datasets are the moat collides with Route Mapper's current architecture (`README.md#stack`), which ships 100% of its curated graph, indices, hazard archives, and cost constants as static JSON in `dist/` on GitHub Pages (~840 kB gzipped). Any competitor or AI agent can download your normalized JSON in one HTTP request unless paid layers move behind an authenticated backend — immediately ending the zero-server cost model praised in Appendix E.

gemini: [Positioning Contradiction & Liability Trap] The table promises "Defensible investment recommendations," whereas Section 12 and Appendix F explicitly retreat to "preliminary screening and due diligence." Marketing "defensible investment recommendations" for €25M–€50M industrial capex creates professional indemnity / errors-and-omissions (E&O) reliance exposure that €29–€499 report fees cannot insure.

opus: [The archive is already public] Gemini is right that `dist/` can be downloaded, but the bigger leak is git. The GitHub repo is public, and its history already holds about 480 versions of the hazard files since 20–21 August 2026, plus 117 of the conflict zones. So the "historical data nobody can recreate" exists, but anyone can clone it. The repo also has no licence file, so reuse terms are unstated. Decide now which new data goes to a private repo or bucket. Keep the public map as marketing; don't call what it publishes a moat.

## 2. The bigger vision: Global Industrial Location Intelligence

I really like your industrial location idea.

In fact, I think it has greater commercial potential than the original Route Mapper itself.

Imagine a platform where someone can click **anywhere on Earth** and answer:

> What would happen if I built my business here?

Not just whether a location is good or bad, but how that location would affect the entire business operation.

- Transportation costs.
- Infrastructure dependencies.
- Access to suppliers.
- Access to customers.
- Construction feasibility.
- Energy costs.
- Workforce availability.
- Natural disaster exposure.
- Water availability.
- Long-term climate exposure.
- Political and economic stability.
- Business continuity.

You would effectively be building a **geospatial decision engine for industrial investment**.

Possible product positioning:

> **Evaluate any industrial location on Earth before investing millions into it.**

The important advantage is that you're not starting from zero. Route Mapper already provides the transportation network and a meaningful portion of the environmental intelligence.

gemini: [Missing Detail — Resolution Gap] Claiming Route Mapper "already provides the transportation network" overstates current resolution for parcel-level capex: per `README.md#known-limitations`, civilian routing spans only ~490 global trunk nodes, rail is a sparse hand-curated trunk set, air is an O(n²) runtime mesh (~119k edges that explodes to ~2M at 2,000 nodes), and truck legs are great-circle straight lines with a 1.3x detour factor (`maxLegKm: 700` in `src/data/costs.config.json`) that ignore highways, bridges, and river crossings. Clicking "anywhere on Earth" today cannot distinguish a motorway-connected industrial park from an unbridged pasture 30 km away.

opus: [Coverage gap in our own example] None of the five cities compared in section 6 (Wrocław, Brno, Debrecen, Timișoara, Košice) is in `nodes.json`. The engine cannot currently route to a single site in our flagship example. Gemini slightly overstates the truck problem, since legs that would cross water already follow a land corridor, but the conclusion holds: today's graph is for corridors between hubs, not for choosing sites.

## 3. How I would structure the entire platform

I would stop thinking about Route Mapper as a single-purpose application.

Instead, make it a platform containing several interconnected modules.

```text
                    ROUTE MAPPER
               Global Decision Intelligence
                         │
       ┌─────────────────┼──────────────────┐
       │                 │                  │
   ROUTE IQ          LOCATION IQ        FLEET IQ
       │                 │                  │
 Transportation      Industrial         Operational
   planning          investment         profitability
       │                 │                  │
       └─────────────────┼──────────────────┘
                         │
                     COST IQ
                         │
               Financial modelling
                         │
                     RISK IQ
                         │
              Continuous monitoring
                         │
              SHARED INTELLIGENCE
         Geography • Infrastructure • History
         Economics • Environment • Logistics
```

One map. One underlying data platform. Multiple commercial applications.

Every new dataset you integrate should ideally improve several products simultaneously.

gemini: [Business Model & Naming Risk] Launching five sub-brands (`ROUTE IQ`, `LOCATION IQ`, `FLEET IQ`, `COST IQ`, `RISK IQ`) fragments positioning across five disjoint budget holders (freight forwarders, corporate real-estate/capex teams, small trucking carriers, procurement, and enterprise risk). Worse, **LocationIQ** (`locationiq.com`) is already an established commercial geocoding/routing API provider in this exact geospatial domain, and **RouteIQ** (Zoho) and **FleetIQ** already exist commercially — creating immediate trademark and search-collision risk.

opus: [Naming] Agree with dropping the five IQ names. One product and one buyer until someone pays. I have not checked the trademark claims; do a proper search before using any of these names publicly.

## 4. Location IQ — your flagship product

### Step 1: Select what you're planning to build

The customer selects an investment type.

| Investment type | Important factors |
|---|---|
| Distribution warehouse | Road access, customer proximity, labour |
| Manufacturing factory | Energy, workforce, suppliers, logistics |
| Assembly plant | Component sourcing, labour, export access |
| Cold storage | Electricity reliability, temperature, road access |
| Data centre | Electricity, cooling, fibre connectivity |
| Commercial dockyard | Water depth, tides, maritime access, land |
| Container terminal | Shipping connectivity, rail, road capacity |
| Food processing plant | Water, agricultural suppliers, refrigeration |
| Logistics hub | Multimodal connectivity, trade corridors |
| Recycling facility | Material supply, regulation, energy |
| Solar farm | Irradiation, terrain, grid access |
| Battery factory | Energy, water, raw materials, transport |

Each investment type should have a different evaluation model.

A location that is excellent for a warehouse might be completely unsuitable for a data centre.

### Step 2: Select a location

Allow the user to:

- Click anywhere on the globe.
- Enter coordinates.
- Search an address.
- Draw a land parcel.
- Upload a GeoJSON or KML boundary.
- Select multiple candidate locations.

The application generates an initial location assessment.

### Step 3: Define business requirements

For example:

```text
PROJECT: European Distribution Centre

Required land:                 50,000 m²
Building footprint:            25,000 m²
Employees:                           120
Annual inbound containers:         4,500
Annual outbound trucks:           12,000
Annual electricity demand:       2.4 GWh
Operating period:               20 years
Investment budget:            €25 million

Primary suppliers:
  Shanghai                      45%
  Shenzhen                      30%
  Istanbul                      25%

Primary customers:
  Germany                       40%
  Poland                        25%
  Czech Republic                20%
  Austria                       15%
```

This is where your routing engine becomes extremely valuable.

You're not simply assessing geography. You're assessing **whether the location makes sense for this particular company**.

gemini: [Scope Explosion] Supporting 12 facility archetypes violates Section 3's shared-dataset premise: a commercial dockyard needs bathymetry, dredging permits, and tidal charts; a data centre needs substation MVA headroom, dark-fibre diversity, and wet-bulb cooling hours; a battery plant or recycling facility needs IED/Seveso environmental permitting and hazmat discharge rights. Building 12 evaluation models pre-revenue guarantees shallow, untrustworthy scores across all 12 instead of decision-grade depth in one.

gemini: [Facility-Sizing Endogeneity Loop] Step 3 treats building footprint (`25,000 m²`), inbound containers (`4,500`), outbound trucks (`12,000`), and capex (`€25M`) as fixed exogenous inputs. In reality, site location determines lead time, port drayage vs. intermodal rail split, and safety-stock buffer — which in turn alters required pallet positions, building floor area (`m²`), fleet size, and capex. Optimizing location on fixed logistics and footprint assumptions leaves a circular dependency unresolved.

gemini: [Missing Detail — Customs, Trade Regimes & VAT Cash Flow] Mixing suppliers in China (`75%`) and Turkey (`25%`) for an EU hub omits EU-Turkey Customs Union status (ATR movement certificates vs. Chinese MFN tariffs/anti-dumping), EU CBAM carbon border compliance, free-trade/bonded warehouse status, and import VAT deferment regimes (e.g., Dutch Article 23 vs. upfront cash VAT at entry ports), which routinely swing working-capital needs by millions of euros.

opus: [Keep the first model simple] Gemini's point about building size depending on location is correct but not a pilot problem. When the customer compares existing buildings, size is an input. Of the 12 facility types, keep one: warehouses. Customs and VAT matter only when candidate sites are in different countries or use different entry ports, so ask about them at intake instead of modelling them.

## 5. What the location report should contain

### A. Transportation accessibility

A significant portion of this builds on what you already have.

```text
TRANSPORTATION ACCESSIBILITY

Nearest motorway             4.2 km
Nearest freight railway      8.1 km
Nearest cargo airport       62.0 km
Nearest container port     184.0 km
Nearest inland terminal     21.0 km

Accessible markets

Within 2 hours          4.2M people
Within 4 hours         18.7M people
Within 8 hours         68.3M people

Logistics accessibility:      87/100
```

Add actual road-network isochrones rather than simple circles.

For example:

- One-hour trucking area.
- Four-hour trucking area.
- One-day trucking area.
- Two-day delivery coverage.
- Reachable population.
- Reachable economic activity.

This could be an entire paid product by itself.

gemini: [Missing Detail — HGV Legal Driving Rules] Standard Valhalla/OSM truck isochrones model continuous road speed and ignore mandatory EU Regulation (EC) No 561/2006 tachograph rules (45-minute break after 4.5 h, 9 h daily driving limit, 11 h rest), Sunday/holiday HGV bans (Germany, Austria, Poland, Czechia), ADR tunnel categories, and 40-tonne bridge/axle limits. Naive "8-hour" or "two-day" road isochrones overestimate legal HGV reach by 25–40%.

opus: [Gemini's 25–40% is not supported] Driving-time rules do matter, but the error depends on the time window. In an 8-hour window with one 45-minute break, a driver can legally drive 7.25 h, about 9% less than 8 h. Over two days with one driver it is far worse: roughly 18–20 h of legal driving out of 48 h. So apply the rules explicitly for each window instead of using one correction percentage.

### B. Natural and environmental exposure

Leverage your existing hazard pipelines, but expand from current events into long-term site suitability.

| Risk | Assessment |
|---|---|
| River flooding | Moderate |
| Coastal flooding | Low |
| Earthquakes | Low |
| Wildfires | Moderate |
| Extreme heat | High |
| Drought | Moderate |
| Severe storms | Low |
| Landslides | Low |
| Water scarcity | High |
| Historical temperature extremes | −22°C to +39°C |

Include:

- Historical exposure.
- Annual probability where supported by credible models.
- Seasonal patterns.
- Long-term climate projections.
- Estimated operational consequences.
- Potential mitigation requirements.

For a 30-year industrial investment, historical and projected exposure is considerably more valuable than today's weather.

gemini: [Observation-Bias Loop] Extrapolating Route Mapper's live alert feeds into 30-year site suitability introduces severe sensor and reporting bias: per `README.md`, `hazardHistory.json` holds ~1 year of coarse alert circles, `PEGELONLINE` river gauges stop downstream of Budapest, `WMO SWIC` skips area-code-only warnings, and `UCDP` runs in arrears while dropping ~14% of events with coarse geocoding. Turning uneven operational feeds into long-term probabilities systematically penalizes well-instrumented EU/US regions while scoring unmonitored regions as artificially low-risk.

opus: [History is shorter than stated] `hazardHistory.json` starts on 21 August 2026, so it holds four months, not Gemini's "~1 year"; one year is only its size cap. It has not seen a single full season cycle. For site risk, use published long-term hazard models and keep our archive for "what happened recently".

### C. Infrastructure availability

This is where I would invest heavily in new datasets.

#### Electricity

- Industrial electricity prices.
- Nearby substations.
- Transmission networks.
- Historical grid reliability where available.
- Regional generation mix.
- Renewable energy availability.

#### Water

- Water availability.
- Industrial water costs.
- Water stress.
- Drought history.
- Nearby rivers and reservoirs.

#### Connectivity

- Fibre connectivity.
- Internet availability.
- Submarine cable connectivity.
- Telecommunications infrastructure.

#### Land and terrain

- Elevation.
- Average slope.
- Land cover.
- Soil characteristics.
- Protected environmental areas.
- Existing development.
- Potential expansion space.

Important: proximity to infrastructure does not establish available capacity or connection rights. Your reports should distinguish observed infrastructure from confirmed utility availability.

gemini: [Missing Detail — Grid Queues & Municipal Zoning] For European industrial capex (`2.4–12 GWh/yr`), national electricity tariffs and distance to a substation are secondary to **HV/MV grid connection queues** (routinely 3–8 years across EU grids) and **regional distribution network charges** (e.g., German *Netzentgelte* vary by >€0.04/kWh regionally, hidden by Eurostat national averages). Likewise, flat `<3°` undeveloped land outside flood zones in Europe is overwhelmingly legally protected agricultural land where municipal industrial rezoning (*Bebauungsplan* / MPZP / Územní plán) and EIA take 2–7 years or fail outright.

### D. Economic and workforce intelligence

For each candidate location:

- Average industrial wages.
- Employer contributions.
- Regional unemployment.
- Working-age population.
- Industrial employment density.
- Electricity prices.
- Diesel prices.
- Corporate taxation.
- Industrial land prices where available.
- Regional investment incentives.
- Currency volatility.

Allow customers to override every financial assumption.

This lets you provide useful estimates globally while supporting highly accurate customer-specific calculations.

gemini: [Missing Detail — Labor Saturation & Directionality Trap] Regional unemployment and working-age headcount within 60 minutes are misleading without modelling **competing industrial employers and blue-collar public-transit commutes**: sub-3% unemployment in hubs like Wrocław or Brno is a *negative* hiring signal indicating severe labor exhaustion, poaching, and 20%+ annual warehouse turnover, whereas >12% unemployment often reflects structural skill or transit gaps.

### E. Supply chain dependency analysis

This is where you can differentiate yourself from conventional property intelligence platforms.

A typical location intelligence product might tell you:

> This property is 40 km from a major port.

Your product should tell them:

> Locating your factory here would make 68% of your inbound components dependent on a single maritime corridor. A disruption lasting 30 days could require an additional €1.2 million in working capital.

Then offer alternative sourcing and transportation scenarios.

That's a much more valuable business decision.

## 6. The killer feature — compare locations financially

I would make this the central commercial feature.

Imagine a company deciding where to build a new factory.

They select five candidate locations:

- Wrocław, Poland.
- Brno, Czech Republic.
- Debrecen, Hungary.
- Timișoara, Romania.
- Košice, Slovakia.

Your platform generates:

### Industrial investment comparison

*Illustrative figures only.*

| Metric | Wrocław | Brno | Debrecen | Timișoara | Košice |
|---|---:|---:|---:|---:|---:|
| Initial investment | €24M | €27M | €21M | €19M | €22M |
| Annual labour | €4.2M | €4.8M | €3.7M | €3.1M | €3.9M |
| Annual energy | €1.3M | €1.5M | €1.2M | €1.4M | €1.3M |
| Annual inbound logistics | €2.1M | €2.3M | €2.6M | €2.9M | €2.5M |
| Annual outbound logistics | €1.4M | €1.5M | €1.9M | €2.2M | €1.8M |
| Annual operating cost* | €9.0M | €10.1M | €9.4M | €9.6M | €9.5M |
| 10-year total* | €114M | €128M | €115M | €115M | €117M |

*Simplified totals excluding other expenses, inflation and discounting.*

Suddenly, the location with the lowest wages and cheapest land isn't necessarily the best investment.

Add a recommendation:

> Wrocław has the lowest estimated ten-year cost under the current assumptions. However, its advantage over Debrecen is less than 1%, so the decision is sensitive to energy and transportation prices.

Then add sensitivity analysis.

### Interactive financial simulation

```text
Investment period        ─────────●───  20 years
Discount rate            ───●─────────   7%
Fuel price change        ────────●──── +30%
Electricity change       ──────●────── +15%
Wage growth              ────●────────   5%
Container volume         ─────────●───  8,000
```

Recalculate everything dynamically:

- Total cost of ownership.
- Net present value of costs.
- Break-even year.
- Financial exposure.
- Sensitivity to changing assumptions.
- Probability of one location outperforming another, where defensible distributions exist.

**This is something I would pay significantly more for than a map subscription.**

gemini: [Math & Ranking Reversal Under Discounting] Section 6 ranks Wrocław #1 (`€114M`) ahead of Debrecen (`€115M`) and Timișoara (`€115M`) using undiscounted 10-year sums (`Capex + 10 × Opex`), yet immediately introduces a `7%` discount rate slider below. Applying that exact `7%` discount rate over 10 years (`PV annuity factor = (1 − 1.07⁻¹⁰)/0.07 = 7.0236`) **flips the ranking completely**: Timișoara becomes #1 at **€86.43M** (`€19M + €9.6M × 7.0236`), Debrecen #2 at **€87.02M** (`€21M + €9.4M × 7.0236`), and Wrocław drops to #3 at **€87.21M** (`€24M + €9.0M × 7.0236`), because €3M–€5M lower Year-0 capex outweighs €0.4M–€0.6M/yr higher future opex.

gemini: [Omitted Financial Drivers] Three omitted variables in the five-city table each exceed the €1M headline spread by 5x–10x: (1) **EU Regional Aid / GBER state subsidies**, where Eastern Hungary (Debrecen), Eastern Slovakia (Košice), and Romania (Timișoara) routinely grant 30%–50% capex cash grants or tax holidays (€6M–€10M savings); (2) **Year-10/20 terminal real-estate residual value** (industrial buildings in liquid core markets retain far higher exit value than secondary locations); and (3) **divergent currency & nominal wage inflation** across EUR (Košice) vs. PLN, CZK, HUF, and RON, which invalidates applying one uniform `5%` wage-growth slider across all five cities.

opus: [The honest answer is a tie] I reran the table. Gemini's 7% figures are correct, but "flips the ranking completely" is too strong: the top three are within 1% (€86.4M–€87.2M), and the winner depends on the horizon. At 7%, Timișoara wins up to 12 years and Wrocław wins from 13. The slider mock-up shows 20 years, where Wrocław leads again (€119.4M vs €120.6M Debrecen and €120.7M Timișoara). Add the slider's 5% wage growth and Timișoara leads again at 20 years (€136.6M vs €140.9M Wrocław). On a 10-year view the switch comes at a discount rate of about 3.5%.

opus: [What to build from this] Don't show a winner; show what flips it: "Wrocław wins if you stay 13+ years and wages grow slowly." That sentence is worth more than the ranking. Treat Gemini's subsidy figures as unverified: aid depends on region, company size and activity, and EU block-exemption rules exclude the transport sector from regional aid, so check whether a logistics operator qualifies at all.

## 7. An even bigger feature — reverse location search

Most applications let you select a location and analyze it.

I would eventually allow the opposite.

> Find me the best location to build a 40,000 m² distribution warehouse in Central Europe.

Requirements:

```text
Must have:
✓ Motorway within 10 km
✓ Freight terminal within 30 km
✓ At least 500,000 people within 60 minutes
✓ Outside identified high flood-risk zones
✓ Terrain slope below 3°
✓ EU member state

Optimize for:
  40% Transportation cost
  25% Labour cost
  15% Energy cost
  10% Environmental risk
  10% Expansion potential
```

The platform evaluates geographical cells and produces a suitability heatmap.

```text
Best candidate regions

1. Western Poland             91/100
2. Northern Czech Republic    88/100
3. Eastern Germany            84/100
4. Western Slovakia           81/100
5. Northern Hungary           78/100
```

Then allow the user to drill down into specific candidate parcels.

This would require substantial additional work, but it's potentially one of the most defensible capabilities you could build.

Technically, I would investigate:

- H3 or S2 geographical indexing.
- PostGIS.
- GeoParquet.
- Raster-based suitability analysis.
- Precomputed regional accessibility.
- Multi-criteria decision analysis.
- Pareto optimization.

Don't force everything into one arbitrary score. Show the trade-offs between cost, accessibility and risk.

gemini: [Combinatorial Routing Loop & Cadastre Gap] Reverse search cannot precompute "40% Transportation cost" on a static H3/S2 grid because transport cost depends dynamically on each customer's bespoke supplier origins and hundreds of delivery drop zones — requiring millions of road/multimodal shortest-path queries unless staged through aggressive hierarchical pruning (zoned industrial estates first, exact OD matrix only on top N survivors). Furthermore, H3 hexagons ignore legal cadastre parcel ownership and municipal zoning, risking heatmaps whose "91/100" hexes consist of fragmented farm plots or bisected rail corridors.

opus: [Reverse search is less impossible than Gemini says] It does not need millions of separate route queries. One shortest-path run per supplier or customer zone gives the cost to every cell, so 200 zones means about 200 runs, and changing weights is then only arithmetic. The real blockers are the road network, zoning data and unknown land availability. Still defer it, but for those reasons.

## 8. FleetProfit as an integrated Route Mapper module

I completely agree with integrating FleetProfit rather than building another standalone application.

I would actually make it broader than FleetProfit.

### COST IQ — a modular transportation economics engine

Every transportation mode gets its own financial model.

The free version provides your existing estimated costs.

The paid version allows detailed operational modelling.

#### 🚛 Truck economics

**Vehicle ownership**

- Purchase price.
- Financing.
- Leasing.
- Residual value.
- Depreciation.
- Insurance.
- Registration.
- Annual mileage.

**Operating costs**

- Fuel consumption.
- Diesel prices by country.
- AdBlue.
- Tyre wear.
- Maintenance.
- Repairs.
- Road tolls.
- Driver wages.
- Accommodation.
- Ferry crossings.
- Parking.
- Waiting time.

**Commercial factors**

- Empty kilometres.
- Return cargo probability.
- Desired margin.
- Vehicle utilization.
- Payment terms.

#### 🚢 Maritime economics

- Vessel charter rates.
- Bunker fuel.
- Consumption at different speeds.
- Canal tolls.
- Port fees.
- Terminal handling.
- Container rental.
- Demurrage and detention.
- Insurance.
- Emissions costs.

#### ✈️ Air cargo economics

- Chargeable weight.
- Volumetric weight.
- Fuel surcharges.
- Airport handling.
- Storage.
- Aircraft capacity.
- Customer-provided carrier rates.

#### 🚂 Rail economics

- Wagon rental.
- Traction costs.
- Track access charges.
- Terminal handling.
- Gauge changes.
- Border processing.
- Electricity and diesel.
- Last-mile trucking.

### How it should appear inside Route Mapper

When selecting a route:

```text
SHANGHAI → WARSAW

Distance                   21,430 km
Estimated transit             39 days

COST BREAKDOWN
─────────────────────────────────────

✓ Basic transportation       €3,280
✓ Fuel adjustments             €320
✓ Canal tolls                  €140

🔒 Terminal handling           + Add
🔒 Cargo insurance             + Add
🔒 Customs and duties          + Add
🔒 Inventory carrying cost     + Add
🔒 Last-mile delivery          + Add
🔒 Delay exposure              + Add
🔒 Carbon cost                 + Add

Estimated subtotal           €3,740

[ Unlock detailed cost modelling ]
```

This gives you a natural monetization mechanism without destroying the free experience.

### But don't charge for every individual checkbox

That would quickly become annoying.

Sell logical packages:

| Module | Proposed price |
|---|---:|
| Truck Cost Intelligence | €19/month |
| Maritime Cost Intelligence | €29/month |
| Air & Rail Cost Intelligence | €29/month |
| Complete Cost Intelligence | €59/month |
| Fleet Management | €79/month |
| Enterprise cost integration | Custom |

Allow users to enable and disable individual cost elements within their purchased module.

gemini: [Business Model Persona Split] Bundling carrier asset-ownership math (`AdBlue, tyre wear, residual value, driver accommodation` at `€19/mo`) with global shipper landed-cost modelling (`Shanghai → Warsaw`, customs, inventory capital) conflates two incompatible buyers: small trucking owner-operators (who run regional spot/contract road lanes, never buy ocean/air modules, and churn heavily on SMB tools) vs. corporate shippers/3PLs (who buy all-in carrier lane rates rather than modelling AdBlue).

gemini: [Missing Unit & Double-Counting in Route Card] The `SHANGHAI → WARSAW` card (`21,430 km`, `39 days`, `€3,740`) omits the pricing unit (1 TEU, 1 FEU, or 20t shipment), charges `€140` canal tolls on a 21,430 km / 39-day profile that matches a toll-free Cape of Good Hope routing (while `README.md` prices Suez at `~€39`/container), and adds `€320 Fuel adjustments` on top of basic sea freight even though `src/data/costs.config.json` already scales 100% of sea rates by CCFI (`share: 1`), which embeds carrier bunker surcharges.

opus: [Gemini has the wrong route] I ran Shanghai → Warsaw in our engine for 24 December 2026, 20 t. It goes via Suez: 24,938 km, 32 days, €2,625. Forced via Cape Town it is 32,773 km, 44 days, €3,540. The engine's distances include a 15% sea detour factor; without it the Suez route is about 21,700 km, close to the card's 21,430 km. So the card describes Suez, and a canal toll belongs there. Gemini is right that €140 does not match our €39 and that the unit is missing.

opus: [Fix this before any paid demo] The same query for 1 August 2027 returns a "cheapest" route along the Russian Arctic coast (Pevek, Sabetta, Murmansk) at €2,136, because the Northern Sea Route is open in the model from July to November with a €0 toll and only a small surcharge. A logistics professional would stop trusting the tool at that point. Make that route opt-in, or price in icebreaker escort, insurance and sanctions risk.

## 9. One cost element almost everyone overlooks

### The cost of capital locked in transportation

This is particularly interesting for your existing multimodal routing engine.

Suppose a company is transporting €500,000 worth of goods.

| | Sea | Rail | Air |
|---|---:|---:|---:|
| Transportation | €3,000 | €6,000 | €18,000 |
| Transit | 45 days | 18 days | 3 days |
| Inventory carrying rate | 18% | 18% | 18% |
| Capital carrying cost | €11,096 | €4,438 | €740 |
| Total economic cost | €14,096 | €10,438 | €18,740 |

With these assumptions, rail is actually cheaper than sea.

Your existing cheapest-route calculation might choose sea. A financial optimization engine could choose rail.

The basic calculation is straightforward:

```text
Inventory carrying cost =
    Cargo value × Annual carrying rate × Transit days / 365
```

Then expand it with:

- Product depreciation.
- Spoilage.
- Stockout exposure.
- Late delivery penalties.
- Insurance differences.
- Working capital financing.
- Expected disruption costs.

You could introduce additional routing objectives:

- Cheapest freight.
- Fastest.
- Most reliable.
- Lowest total economic cost.
- Lowest emissions.
- Best risk-adjusted cost.

**Lowest total economic cost would be my first paid routing objective.**

gemini: [Double Counting & Parameter Bias in Section 9] While the arithmetic holds (`500,000 × 0.18 × 45 / 365 = €11,095.89`), the claim that rail beats sea relies on four fragile assumptions: (1) textbook `18%` inventory carrying rates bundle ~8–10% WACC with ~4–6% physical warehouse storage/handling and ~2% insurance/obsolescence — applying `18%` in transit (where ocean vessels provide free floating storage) while separately charging cargo insurance and destination warehouse rent double-counts both storage and insurance; (2) arriving 27 days earlier shifts stock into paid destination pallet racks unless safety stock is simultaneously cut; (3) `€500,000` cargo value is 5x–10x above typical containerized goods (`€50k–€100k/FEU` — at `€80,000` even with an `18%` rate, sea totals `€4,775` vs. rail `€6,710`, reversing the winner by `€1,935`), while `€18,000` air freight buys only ~6.7 tonnes at `$3.05/kg` (`README.md`), not a 20t container (~€53k+); and (4) China→Europe rail crosses Russia/Belarus, where sanctions, insurance exclusions, and `restrictions.json` block many Western shippers regardless of theoretical carrying savings.

opus: [Best idea in the document, if the cargo value is realistic] Rail beats sea only above a break-even cargo value: at 18% and these prices, about €225,000 per shipment; at 10%, about €406,000. Show that threshold instead of a €500,000 example. It is also the cheapest paid idea to test, because the engine already gives cost and time, so it needs one input (cargo value) and one formula.

opus: [Two corrections to Gemini] (1) Faster transit does not by itself push stock into paid racks: a planner orders later, and shorter lead time normally lowers safety stock. (2) `restrictions.json` does not block China–Europe rail through Russia. It bans only trucks and aircraft there, and the engine happily offers Shanghai → Moscow → Warsaw by rail at €5,741 in 10 days. The sanctions concern is real, but our app does not handle it. Ten days also looks optimistic against the 18 days used here.

## 10. The business model I would actually use

I wouldn't rely exclusively on subscriptions.

Industrial location selection is an occasional activity. A company might build a factory once every ten years. It doesn't necessarily want another monthly subscription.

You need different monetization models for different customer behaviours.

| Product | Monetization | Price to test |
|---|---|---:|
| Public map | Free | €0 |
| Basic location screening | Per report | €29 |
| Detailed location assessment | Per report | €149 |
| Five-location comparison | Per project | €499 |
| Industrial feasibility screening | Per project | €999+ |
| Truck economics | Subscription | €19/month |
| Complete transportation economics | Subscription | €59/month |
| Continuous location monitoring | Subscription | €29/site/month |
| Supply chain monitoring | Subscription | €99/month |
| Consultant workspace | Subscription | €249/month |
| White-label reporting | Subscription | €499/month |
| Data API | Usage-based | Custom |

These are initial pricing hypotheses, not established market prices.

The most interesting customers might not even be the companies building factories.

### Sell to businesses that repeatedly advise other businesses

- Industrial real estate brokers.
- Commercial property developers.
- Site selection consultants.
- Engineering consultancies.
- Investment promotion agencies.
- Logistics consultants.
- Insurance brokers.
- Industrial construction companies.
- Private equity firms.
- Economic development agencies.

A manufacturer might need one report.

A consultant might need 30 reports every month.

**Sell the tools to the people who already sell the expertise.**

gemini: [SKU Cannibalization Loop] Twelve monetization tiers from €0 to €999+ create immediate internal arbitrage: a consultant on the `€249/month` workspace running 30 reports/month pays **€8.30 per report**, cannibalizing the `€149–€999` per-project tiers by >94% and risking negative gross margin once commercial routing, geocoding, or parcel APIs bill per call.

gemini: [Adviser Incentive Loop] Industrial real-estate brokers are predominantly paid **landlord leasing commissions (% of headline rent signed)**; a tool whose core output (Appendix B) tells the tenant to demand a €24,000/yr rent cut or walk away directly reduces a landlord-aligned broker's commission, while large site-selection consultancies bill €30k–€150k for proprietary studies and view €499 transparent client-editable spreadsheets as fee cannibalization. Tenant-rep logistics advisers, 3PL solution-design teams, and mid-market supply-chain heads have much cleaner incentive alignment.

opus: [Too many prices] Agree with Gemini on overlap. Start with one price for one comparison. Add a subscription only after the same customer has bought twice.

## 11. What data I would start collecting immediately

This is where I would spend the next year building your competitive advantage.

| Dataset | Potential source | Priority |
|---|---|---|
| Real road networks | OpenStreetMap, Valhalla | Critical |
| Population density | WorldPop, GHSL | Critical |
| Terrain and slope | Copernicus DEM | Critical |
| Land cover | ESA WorldCover | Critical |
| Flood exposure | JRC, national flood maps | Critical |
| Industrial electricity prices | Eurostat, EIA | Critical |
| Labour costs | Eurostat, ILOSTAT | Critical |
| Historical climate | ERA5 | High |
| Water stress | WRI Aqueduct | High |
| Industrial infrastructure | OpenStreetMap, national registers | High |
| Economic activity | World Bank, regional statistics | High |
| Night-time economic activity | VIIRS | High |
| Solar potential | Global Solar Atlas | Medium |
| Protected areas | Protected Planet, national sources | Medium |
| Industrial land prices | National and commercial sources | High |
| Historical transportation disruptions | Your own archive | Critical |
| Actual transportation costs | Opt-in customer contributions | Very high |

These are candidate sources; commercial licensing, redistribution rights, coverage and accuracy would need individual verification.

gemini: [Unflagged Licensing & ShareAlike Blockers] Beyond the four sources flagged in Appendix F, three additional legal traps hit Section 11 directly: (1) **OpenStreetMap** (`ODbL 1.0`, https://opendatacommons.org/licenses/odbl/1-0/) and OSM-derived **WorldPop** layers impose viral ShareAlike obligations if fused with proprietary land/rate layers into a single Derivative Database rather than kept strictly separate as a Collective Database or rendered Produced Work; (2) **IMF PortWatch** (`README.md` currently lists it as "Free use with attribution") falls under IMF Copyright and Usage terms (https://www.imf.org/external/terms.htm) requiring prior written permission from `copyright@imf.org` before systematic downloading or **any commercial reuse**; and (3) reselling archived publisher cyber RSS feeds (`SecurityWeek`, `CyberScoop`), ReliefWeb reports, or academic conflict tables (`UCDP`) inside paid monitoring or Data APIs triggers copyright and EU *sui generis* database-right restrictions.

gemini: [Cold-Start Calibration Loop] Ranking "Actual transportation costs — Opt-in customer contributions" as Very High priority creates a circular cold-start loop: shippers' contracted carrier rates are almost universally governed by bilateral confidentiality clauses, and buyers will neither manually upload sensitive rate tables into an unvalidated app nor opt into cross-tenant pooling (which Appendix E requires to remain optional).

opus: [Licences, checked 24 December 2026] (1) **OpenSanctions** is CC BY-**NC** 4.0 and businesses need a paid licence ([source](https://www.opensanctions.org/licensing/)). Our README says CC-BY 4.0, which is wrong; correct it now, even without a paid product. (2) **IMF** asks you to email for permission before commercial reuse of its data ([source](https://www.imf.org/en/About/copyright-and-terms)); I found no separate PortWatch licence. (3) **CARTO** looks easier than feared: its page lists a free commercial tier of up to 1 million tile requests a month ([source](https://carto.com/basemaps/)); confirm the current terms and whether a key is needed. The warehouse pilot needs none of these three, so leave them out of the paid report.

### A particularly interesting dataset: satellite-derived economic activity

You could eventually monitor:

- Industrial expansion.
- New warehouse construction.
- Urban growth.
- Changes in land use.
- Expansion of commercial infrastructure.
- Changes in night-time illumination.

Imagine selecting an area and seeing:

> Industrial development within 25 km has increased by 34% over the last five years.

This would be valuable for industrial real estate investors, even without the transportation functionality.

## 12. The feature that would make your reports trustworthy

### Every number should have a source, date and confidence level

For example:

```text
Industrial electricity price

€0.142 / kWh

Source:          Eurostat
Period:          H1 2026
Resolution:      National
Confidence:      Medium
Last checked:    18 December 2026

[ Override with contracted price ]
[ View methodology ]
```

And distinguish between:

| Classification | Meaning |
|---|---|
| Observed | Directly measured data |
| Official | Published government statistics |
| Derived | Calculated from underlying datasets |
| Estimated | Model-based approximation |
| Forecast | Future projection |
| Customer input | Supplied by the customer |
| Unknown | Insufficient information |

Never treat missing data as zero risk.

A customer making a €50 million investment needs to know not only what your application knows, but **what it doesn't know**.

Your product should support preliminary screening and due diligence, not pretend to replace engineering surveys, legal assessments or confirmed utility connections.

That transparency could itself become a competitive advantage over generic AI-generated reports.

gemini: [Missing Detail — Uncertainty Propagation] Displaying `Source: Eurostat, €0.142/kWh, Resolution: National` on a leaf metric does not prevent **false-precision aggregation** when national tariffs, 100 m land-cover rasters, and synthetic `€/km` constants roll up into a single `87/100` score or `€114M` point total. Without explicit error-bar propagation (e.g., outputting `€106M–€124M` whenever a high-weight input has only National/Medium confidence), provenance badges create false precision rather than eliminating it.

opus: [Show ranges first] Agree with Gemini on error ranges. The simplest version: give each input a low, expected and high value, recompute, and say "too close to call" when the ranges overlap. Do this before any 0–100 score. I would drop the single score completely.

## 13. How to build a moat in the age of AI

I would focus on five things.

### 1. Historical accumulation

Start archiving every relevant observation with timestamps, provenance and data quality indicators.

A competitor can copy your code. They cannot retroactively collect observations that were never archived or otherwise preserved.

### 2. Normalization

Convert incompatible international datasets into consistent geographical units, costs, currencies, dates and definitions.

This is tedious, expensive and commercially valuable.

### 3. Calibration

Continuously compare your predictions against actual outcomes.

- Predicted transportation cost versus actual invoice.
- Estimated transit versus actual transit.
- Predicted disruption versus actual delay.
- Estimated operational cost versus observed cost.

Improve your models using verified, permissioned observations.

### 4. Customer-specific intelligence

Once customers have configured their:

- Suppliers.
- Factories.
- Vehicles.
- Contracts.
- Cost assumptions.
- Customer distribution.
- Production requirements.

Your product becomes part of their business decision process.

### 5. Accumulated data quality

Track which sources are consistently accurate, which geographical regions are poorly covered, and where your models systematically overestimate or underestimate.

**The software should become more valuable every month, even if you stop adding new UI features.**

gemini: [Sensor-Drift & Baseline Loop] Accumulating raw live-feed snapshots over years does not automatically build calibrated history: as `README.md` already documents, Suomi-NPP's retirement silently zeroed fire counts, UCDP candidate releases shift monthly, and Hormuz's 180-day rolling window normalized a 99% traffic collapse into "quiet." Without versioned back-casting and frozen reference cohorts (substantial ongoing data-engineering maintenance), multi-year feed archives measure upstream API drift rather than physical risk trends.

opus: [The only moat I believe in] Of the five, calibration is the strong one: predicted cost against real invoices. The other four can be bought or copied with enough effort. Each pilot should therefore end with one question: "May we compare our estimate with what you actually paid?" Even 20 permitted lanes would be more useful than another live feed.

## 14. What I would build next, in exact order

Based on your current [Route Mapper architecture](./README.md#stack), I would prioritize shared foundations rather than immediately building separate products.

| Order | Feature | Commercial purpose |
|---:|---|---|
| 1 | Persistent historical data storage | Build long-term data advantage |
| 2 | Arbitrary coordinate selection | Evaluate any location |
| 3 | Real road routing and isochrones | Enable credible accessibility analysis |
| 4 | Population and economic catchments | Quantify market access |
| 5 | Terrain, slope and land cover | Industrial site screening |
| 6 | Configurable cost engine | First paid transportation module |
| 7 | Cargo value and capital costs | Economic route optimization |
| 8 | Location assessment panel | First Location IQ product |
| 9 | Multi-location comparison | High-value investment analysis |
| 10 | Exportable sourced reports | First transactional revenue |
| 11 | Supplier and customer imports | Personalized business modelling |
| 12 | Reverse location search | Long-term differentiation |
| 13 | Continuous monitoring | Recurring subscription revenue |

I would initially target **warehouses and distribution centres in Europe**.

Not because the product should remain European, but because you can establish a credible standard of data quality there before attempting worldwide industrial feasibility analysis.

Keep worldwide screening available, but clearly indicate regional coverage.

gemini: [Roadmap vs. Validation Loop] Section 14 directly contradicts Appendices A, E, and G: building persistent historical storage (#1), arbitrary coordinates (#2), real road routing (#3), population catchments (#4), and DEM/land cover (#5) before shipping the first configurable cost engine (#6), assessment panel (#8), comparison (#9), and paid report (#10) commits 6–12 months of heavy engineering before testing whether anyone pays €499. Moreover, Step #2 (arbitrary coordinates) is unusable *before* Step #3 (real road routing), because snapping an arbitrary coordinate onto the current ~490-node global trunk graph teleports freight across rivers, borders, and mountain ranges in straight lines.

opus: [My order] (1) Fix trust problems: the Arctic route, the OpenSanctions licence, and Russia rail warnings. (2) Add cargo value and the break-even threshold. (3) Build a local comparison tool that reads a travel-time and toll CSV. (4) Sell it by hand. (5) Only after two paid orders, automate road routing. (6) Everything else waits. Storage, first on Astra's list, needs little work now: the scheduled jobs already commit dated snapshots. The open question there is privacy, not engineering.

## 15. My ultimate vision for your project

Imagine someone opening Route Mapper and entering:

> I want to establish a manufacturing facility supplying Germany, France and Poland. My components come from China, India and Turkey. I need 250 employees, 12 GWh of electricity annually and 40,000 m² of land. Find the most financially attractive regions in Europe over the next 20 years, accounting for transportation, labour, energy and disruption exposure.

Your platform:

1. Identifies suitable geographical regions.
2. Eliminates unsuitable locations.
3. Calculates supplier transportation routes.
4. Calculates customer distribution costs.
5. Estimates labour and energy expenditure.
6. Models environmental exposure.
7. Simulates business disruptions.
8. Calculates long-term financial outcomes.
9. Ranks candidate locations.
10. Generates a fully sourced investment screening report.

AI could provide the conversational interface, but **your deterministic geographical and financial engines would perform the actual analysis**.

That's the important distinction.

An AI chatbot can generate a convincing opinion about where to build a factory.

Your platform should be able to demonstrate, numerically and geographically, **why one location could save €12 million over another, under which assumptions, and what would cause that conclusion to change.**

That is a product worth building.

gemini: [Missing Detail — Brownfield Network Context] Enterprise distribution and manufacturing decisions rarely evaluate a single facility in a vacuum; buyers almost always optimize **incremental network change** (e.g., "Keep existing Duisburg and Milan DCs, reallocate Eastern European postcodes to a new Polish or Czech hub, and compute net cannibalization + inter-depot trunking"). Single-node greenfield evaluation misses the dominant brownfield network-redesign use case.

opus: [Good vision, wrong first promise] Keep this as the long-term picture, but don't put "€12 million" or "anywhere on Earth" on a sales page. Gemini's point about existing networks is important: ask in every interview whether the customer is choosing one building or rearranging several.

---

## Review appendices

The proposal above describes a destination. The first commercial test should be much smaller: **can we help a consultant decide which two warehouses deserve a site visit, and explain what could change that shortlist?**

### A. Sell a decision before building a platform

Start with an industrial property adviser comparing existing distribution warehouses in one Central European market. Existing buildings sidestep some of the hardest unknowns about undeveloped land. The adviser can supply asking rents, building specifications and candidate addresses. Route Mapper contributes the part that changes with the tenant: delivered cost and service coverage across the actual network.

**Offer:** “Send five candidate sites and an anonymized list of delivery destinations. We'll show which sites meet your delivery promise, the annual transport cost difference, and the rent discount needed to justify a less accessible building.”

Ask for a completed project first. Reconstruct its shortlist without seeing the winning site. Then compare the result with the adviser's reasoning. A disagreement is useful if it exposes a missing constraint: a bridge restriction, a one-way gate, a tight receiving window or a carrier contract that reverses the economics.

| Input | Minimum useful detail | If unavailable |
|---|---|---|
| Candidate buildings | Freight entrance, usable floor area, annual occupancy cost | Compare logistics only; calculate rent break-even |
| Customer demand | Destination zone, annual trips, delivery window | Show reachability only, not actual demand served |
| Inbound freight | Origin terminal, trips, equipment type | Label comparison outbound-only |
| Vehicle or carrier | Vehicle restrictions and cost profile, or contracted lane rates | Show distance and hours; withhold unsupported monetary savings |
| Deal breakers | Required capacity, access, operating hours, permissions | Put unresolved requirements in a verification queue |

**Deliverables:** one decision page, one map, a spreadsheet with formulas and source dates, and a short list of questions for the landlord, carrier and utility. The spreadsheet matters: a buyer should be able to challenge a rate without commissioning a new study.

gemini: [Missing Detail — Anonymization & Hindsight Bias] Appendix A is the strongest commercial framing in the document, but two operational details are missing: (1) even "anonymized" ship-to address lists constitute sensitive customer-distribution trade secrets (and GDPR personal data if B2C/sole-trader drops are included), so the intake spec must standardize on **3-digit postal-code zones + annual pallet/trip counts** to avoid stalling for weeks in legal/NDA review; and (2) reconstructing a past project requires locking model weights *before* seeing the adviser's deck, otherwise post-hoc parameter tuning disguises model error.

opus: [Strongest section] This is the product. I would add one rule: write down our prediction and the model version before the adviser reveals the chosen site, so nobody can adjust the result afterwards. Gemini's 3-digit postcode format is the right default, though a zone with a single customer can still identify them.

### B. Worked example: what rent discount buys back a worse location?

Two warehouses offer the same usable area and meet the same capacity requirements. Site B is cheaper to rent, but each round trip is longer. The example assumes dedicated trucks, the same loads, no extra stops and no change in fleet size.

| Input | Site A | Site B |
|---|---:|---:|
| Annual occupancy cost | €900,000 | €720,000 |
| Round trips per year | 12,000 | 12,000 |
| Distance per round trip | 100 km | 112 km |
| Time per round trip | 2.00 h | 2.25 h |
| Distance-only cost | €0.75/km | €0.75/km |
| Time-only cost | €32/h | €32/h |
| Transport cost per trip | €139 | €156 |
| Annual transport cost | €1,668,000 | €1,872,000 |
| **Occupancy + transport** | **€2,568,000** | **€2,592,000** |

Site B saves €180,000 in rent but adds €204,000 in transport. **Site A costs €24,000 less per year at the stated volume.** This is close enough to negotiate rather than declare a definitive winner.

- **Rent threshold:** B matches A at €696,000 per year. Request another €24,000 off B's asking rent.
- **Volume threshold:** €180,000 / €17 ≈ 10,588 round trips. At 9,000 trips B saves €27,000; at 15,000 trips A saves €75,000.
- **Time threshold:** at 12,000 trips B can absorb €15 extra per trip. Extra distance uses €9, leaving €6 for time, or 11.25 minutes. The assumed 15 minutes exceeds that limit by only 3.75 minutes. Verify peak-hour travel before signing.
- **Capacity threshold:** B adds 3,000 vehicle-hours per year. If this requires another vehicle or shift, replace the simple linear comparison with a capacity scenario. Don't count those hours twice.

That last mile of analysis is the commercial product: the buyer has a rent target, a traffic observation to obtain and a staffing question to answer.

gemini: [Omitted Costs & Step-Function Flaws in Appendix B] The arithmetic in Appendix B checks out (`€139` vs. `€156`/trip; `€2,568,000` vs. `€2,592,000`; `10,588.2` trips; `11.25 min`), but four omitted real-world mechanics each exceed the `€24,000/yr` gap and can flip the recommendation: (1) **Central European HGV motorway tolls** (Germany CO₂-differentiated LKW-Maut ~€0.35/km, Austria, Czechia, Poland e-TOLL, Hungary HU-GO: €0.18–€0.35/km) — if Site B's extra 12 km uses tolled highway at €0.25/km across 12,000 trips, tolls add **€36,000/yr** (150% of the entire delta), or reverse the winner if Site A sits behind a tolled section that Site B avoids; (2) **dedicated-fleet step functions**, because under EU Regulation 561/2006 (~1,800–2,000 legal driving hours per driver-year), `3,000 extra vehicle-hours` equals **1.5–1.7 full-time drivers + tractor units** (~€120k–€180k/yr step jump, not a smooth linear rate), while shrinking volume to 9,000 trips leaves dedicated trucks idle rather than saving a full `€17/trip`; (3) **multi-drop milk runs vs. direct stem distance**, because if 12,000 customer drops are consolidated into 3-drop tours (4,000 tours/yr), extra warehouse stem distance hits 4,000 tours (`€68,000`), swinging the net advantage to **Site B by €112,000/yr**; and (4) **triple-net service charges, municipal property-tax differences, inbound trunking direction, and warehouse wage premiums** (paying just €0.50/h more for 45 warehouse staff at a less transit-accessible Site B adds **€45,000/yr**).

opus: [Most of Gemini's "flips" do not flip] The base maths is right. But extra tolls on B's longer route, extra drivers for B and higher wages at B all make **A win by more**; they don't reverse the result. The driver point is also partly double-counted: 3,000 h × €32 = €96,000 is already in the table, so a €120,000–€180,000 step adds only €24,000–€84,000. The multi-drop case changes the example itself, which states 12,000 round trips with no extra stops. The case that really can reverse it is A sitting behind a toll that B avoids. Lesson: ask "trips or drops?" and "which sections are tolled?" first.

### C. Make FleetProfit and Location IQ use the same numbers

Keep one cost model with two views. A dispatcher asks, “What should I charge for this job?” A site adviser asks, “What would 12,000 jobs like this cost from each building?” Both should be able to trace the answer to the same trip calculation.

| Decision | Calculation | Common mistake to prevent |
|---|---|---|
| Accept a job | Revenue minus incremental trip costs | Treating contribution as full profit |
| Quote sustainably | Fully allocated cost / (1 − target margin) | Confusing margin with markup |
| Compare buildings | Sum of annual trips × lane-specific trip cost, plus occupancy and other differences | Multiplying an unweighted average by all trips |
| Compare owned vs outsourced fleet | Comparable door-to-door scope for both choices | Adding driver and fuel costs on top of an all-inclusive carrier quote |
| Compare investments | Initial outlay + discounted annual net costs − discounted residual value | Mixing real cash flows with nominal discount rates |

For example, a €754 fully allocated trip at a 25% target margin requires €1,005.33 recurring, or **€1,005.34 rounded up to cents** to meet the target. A 25% markup gives €942.50 and only a 20% margin.

For a shipment worth €500,000, the sea-to-rail example in section 9 saves 27 days for €3,000 more freight. The break-even annual carrying rate is `3,000 × 365 / (500,000 × 27) ≈ 8.11%`. Below that rate, sea wins on those two costs alone. Establish when the customer actually finances the goods before charging for every day in transit.

**Cost model rules:**

- Keep quoted, modelled, overridden, excluded and unknown items visibly distinct. A locked or unknown item must not silently become €0.
- Define the basis of each rate: per shipment, container, tonne, kilometre, vehicle-hour, stop or year. Record currency, tax treatment, validity and included surcharges.
- Separate cash flow from accounting cost. Do not add a full purchase price, loan principal and depreciation to the same cost total.
- Use explicit empty-return scenarios. Don't assume a paid backhaul without evidence. Preserve the difference between a possible return load and a booked one.
- Compare the cheapest freight route with the lowest economic cost route. If only existing route candidates were re-ranked, say “best among evaluated routes,” not “global optimum.”

gemini: [Missing Detail — Tax Shields, Cube-Out & Indexation] Appendix C's cost rules still omit three commercial essentials: (1) **corporate tax treatment** (warehouse rent and 3PL invoices are 100% tax-deductible opex, whereas freehold land is non-depreciable and buildings depreciate over 25–40 years, altering after-tax NPV); (2) **cube-out vs. weigh-out load factors** (pallets/LDM loading metres vs. payload tonnes — e-commerce and automotive packaging hit volume limits at 6–9 tonnes long before `costs.config.json`'s 20-tonne unit); and (3) **contractual diesel-floater clauses**, which step carrier rates on lagged national fuel brackets rather than continuous spot diesel curves.

opus: [Leave tax out of version one] Pre-tax comparison is enough for a shortlist, as long as the report says so. Do include volume limits: the engine already has a 20 t / 33 m³ unit, so whichever limit is reached first can set the price. A fuel clause can wait until a customer supplies a real contract.

### D. Define what qualifies as a location

A map pin is not a parcel, and a parcel centroid is not a freight entrance. Keep the area being assessed separate from the points where traffic enters the road network.

| Facility | First useful question | Evidence required before a positive recommendation |
|---|---|---|
| Warehouse | Can this building serve the target delivery windows? | Truck-accessible gate, loading hours, validated travel times and customer demand |
| Factory | Does cheaper production outweigh inbound and outbound transport? | Comparable labour assumptions, utility quotations, realistic capacity and material flows |
| Assembly line | Which component can stop production first? | Component demand, alternative suppliers, buffer stock and replenishment lead times |
| Commercial dockyard | Which candidate waterfronts warrant engineering investigation? | Current hydrographic and tidal information, land and water rights, permitting, access and professional assessment |
| Cold store | What does reliable cooling cost at this location? | Load profile, contracted tariff, connection capacity and backup requirements |

For reverse search, classify mandatory requirements as **pass**, **fail** or **unverified** before scoring preferences. A failed hard requirement cannot be offset by cheap labour. A site with unknown flood coverage belongs in the unverified list, not in the low-risk category. Show why each candidate was excluded and what evidence could reopen it.

For business-to-business logistics, prioritize **share of actual orders reachable on time** over raw population. Report the percentage by shipments, revenue and critical customers separately. A site reaching 98% of shipments may still fail if the remaining 2% includes a contractual anchor customer.

gemini: [Missing Detail — Yard Apron, Dock Ratios & Operating Curfews] Beyond a truck-accessible gate, existing European warehouse viability regularly hinges on **dock-door-to-floor-area ratio** (minimum ~1 dock per 800–1,000 m² for cross-dock/high-velocity distribution), **35 m HGV turning apron + trailer staging slots**, and **nighttime noise curfews** (`22:00–06:00` municipal restrictions near residential edges), which break early-morning linehaul departures even when highway travel times look ideal.

opus: [Turn it into a checklist] Dock doors, truck yard space and night restrictions are good additions. Put them in the "questions for the landlord" list as pass / fail / unverified. Don't try to find this data automatically.

### E. Fit the proposal to the existing application

The [current stack](./README.md#stack) runs the routing engine in the browser against published static data. The [deployment workflow](./.github/workflows/deploy.yml) builds the public site and deploys the contents of `dist` to GitHub Pages. Keep that path useful for anonymous exploration. It is not a private workspace or a place to store customer contracts.

| Existing asset | Reuse | Boundary to address |
|---|---|---|
| Multimodal graph | Compare long-distance corridor alternatives | A graph edge does not establish a bookable service or timetable |
| Truck cost estimates | Early regional screening | Current truck legs do not follow actual roads; don't use them for gate-to-gate promises |
| Hazard feeds and history | Dated exposure evidence and change detection | A feed outage is not a quiet day; counted alerts are not a calibrated probability |
| Live conditions | Short-term operational scenarios | Don't extrapolate today's closure across a 20-year investment |
| Map and layer controls | Candidate selection and comparison | Communicate geographic resolution; national statistics are not parcel measurements |
| Browser-side calculations | Private, local pilot calculations where practical | External routing, tile and geocoding requests can reveal locations; disclose and minimize transfers |

**Smallest technical experiment:** use a customer-approved travel-time matrix for a handful of sites and destinations. Compute annual costs and service coverage locally, then export the comparison. This tests the decision before committing to worldwide truck routing. If users pay, automate the matrix, validate truck restrictions and add revision history.

Keep confidential inputs out of the repository, public build, workflow logs and shared caches. Offer saved projects only when private storage, access controls, retention, export and deletion are defined. Cross-customer calibration should be a separate, explicit opt-in, never a condition for using the product.

gemini: [Missing Detail — Bundle Budget & Client-Side IP Exposure] Per `README.md#startup-measurements`, `npm run check:bundle` fails CI above `925 kB` gzipped and the current bundle is already `~840 kB` gzipped (`4.65 MB` minified). Shipping dense European road/rail graphs, H3 rasters, or population grids directly to the browser will immediately blow the bundle budget and stall main-thread WebGL startup — while keeping proprietary scoring weights and curated datasets client-side leaves 100% of commercial IP inspectable in browser DevTools.

opus: [Bundle size is not the blocker] `check:bundle` measures only the main script, and the undersea cables already load on demand. New data can do the same without breaking the 925 kB limit. The real reasons for a backend are secret API keys, licensed data and customer files. I agree with Gemini that a local tool plus a CSV is the right first step.

opus: [Keep unconfirmed sites out of paid reports] The map includes rumoured military sites. They are fine on the public map, but a paid report should leave them out or label them "unconfirmed", because one questionable point can undermine the rest.

### F. Build an evidence record, not just a history table

For each material figure, retain the source, geographic scope, unit, applicable period, publication date, retrieval date, transformation, model version and override history. A report should distinguish **what was known on the decision date** from later corrections.

Before commercial release, review the [source inventory](./README.md#data-sources--attribution) for each intended use: internal analysis, historical storage, commercial display, PDF export, white-label distribution and API resale. Permission for one is not permission for all.

- [OpenSanctions bulk data guidance](https://www.opensanctions.org/docs/bulk/) states that commercial users require a licence. Resolve the discrepancy with the current attribution table before including those data or derived indicators in a paid product.
- Check [CARTO basemap terms](https://carto.com/basemaps/) for the endpoints, keys, traffic and report use intended. Review TeleGeography and Shanghai Shipping Exchange separately.
- When rights or coverage are unresolved, omit the affected result and explain the gap. Archive raw data only when allowed; otherwise preserve permitted metadata and state any limits on reproducing an old report.

**A valuable recurring product:** monitor the assumptions behind a signed-off decision. Instead of sending every regional alert, send “The new carrier quote narrows Site A's annual advantage from €24,000 to €6,000” or “The tariff underpinning your recommendation expires next month.” Preserve the original report and show changes as a new revision.

gemini: [Churn Loop on Post-Lease Monitoring] Monitoring a signed warehouse comparison at `€29/site/month` faces a structural churn problem: industrial warehouse leases lock in for **5 to 10 years** with high break penalties. Once the lease is signed, learning 8 months later that "Site B would now be €18,000 cheaper" is non-actionable sunk-cost trivia unless tied to an upcoming lease-break window, carrier tender renewal, or dynamic multi-depot order-routing switch.

opus: [Monitor before signing, not after] Agree with Gemini that a signed lease makes most alerts useless. Useful moments are the weeks between shortlist and signature, a carrier tender, and a lease break or renewal. Sell a dated re-check at those moments, not a monthly fee.

### G. Validate willingness to pay before scaling

The strongest competitor may be an adviser's existing spreadsheet, not an enterprise software vendor. Interview buyers about their last completed comparison: what took longest, which number the client challenged, what they paid for data and who approved the expense.

| Experiment | Proposed evidence to continue | What to do if it fails |
|---|---|---|
| Interview ten advisers in one market | Three provide anonymized past cases with enough inputs to compare | Narrow the customer or remove the hardest input requirement |
| Reconstruct three decisions | Explain every material difference from the original analysis and identify at least one useful new threshold | Fix the missing model or stop claiming that use case |
| Offer five scoped comparisons at €499 each | Two buyers pay, not merely express interest | Test a different deliverable or buyer before adding features |
| Deliver the paid work | Record analyst hours, data fees, revisions and customer time saved | Automate the largest repeat cost or raise the price |
| Test recurring demand | A buyer orders another project or pays for monitoring | Keep project pricing rather than forcing a subscription |

These are proposed decision rules for a small pilot, not statistical proof of market size. At €499 per project, €50 in direct data fees and six analyst hours at €60/hour leave just €89 before acquisition and overhead. At two hours, the same project leaves €329. Track both time and cash from the first report.

**Defer until proven:** a worldwide parcel catalogue, all transport modes at once, a public resale API, automated investment recommendations, a separate fleet application and an AI chat interface. None is required to sell the first comparison.

gemini: [Unit Economics Deficit — Missing CAC & Intake Friction] Even Appendix G's sober math (`€499 − €50 data − 6 h × €60 = €89` gross margin) omits **Customer Acquisition Cost (CAC), scoping/NDA calls, messy CSV cleaning, and revision rounds**. In B2B advisory sales, if landing 1 paid pilot takes 8 outreach conversations, 3 live demos, data-hygiene back-and-forth, and 1 walkthrough call (~5 hours of founder sales/onboarding time per closed deal = `€300` at `€60/h`), **net unit margin at €499 is −€211 (at 6 analyst hours) to +€29 (at 2 analyst hours)**. Either raise the concierge comparison price to **€1,500–€2,500** or enforce a strict self-serve 3-digit postcode template that caps total touch time under 90 minutes.

opus: [Price] Gemini's margins are correct on its assumptions. With the same 5 sales hours, 6 analyst hours and €50 data cost, €1,500 leaves €790, while €499 loses €211. But €1,500 is still a guess. Quote €1,500 to the first five prospects and record the exact objection. Don't lower the price until you know whether the problem is price, trust or lack of need.

### H. Questions for Claude, Gemini and human reviewers

Review independently before comparing answers. Distinguish verified facts, assumptions, calculations and opinions. Cite primary sources for claims about competitors, licensing or data coverage. If a fact cannot be verified, describe the check needed instead of inventing a value.

1. **Buyer:** Who has the budget, the necessary inputs and a recurring reason to buy? Which proposed customer is least attractive, and why?
2. **Build versus buy:** What could an internal engineer reproduce in a week with public data? Which remaining task would a customer actually outsource?
3. **Competition:** Compare the offer against a spreadsheet plus a routing service, an existing GIS workflow and a specialist adviser. Where does Route Mapper lose?
4. **Scope:** Would you sell a warehouse comparison or truck profitability first? Choose one, name the first customer and cut three features.
5. **Data:** Which required input is hardest to obtain legally and consistently? What useful report survives without it?
6. **Economics:** Recalculate sections 6 and 9 and appendices B and C. Identify double counting, omitted costs and assumptions that could reverse the result.
7. **Geography:** Where would a global screening score imply precision the underlying data cannot support? Specify when to withhold a ranking.
8. **Engineering:** What can remain in the existing browser application, and what truly requires a service? Propose the smallest test before a backend rewrite.
9. **Commercial risk:** What observation within 30 days would convince you to abandon or substantially change this idea?
10. **Independent verdict:** Recommend **build**, **pilot only**, **pivot** or **stop**. Give the strongest counterargument to your own recommendation.

Suggested review output: a one-paragraph verdict, the five biggest risks ranked by impact, corrected calculations, a first paid offer, a 30-day validation plan and a list of claims still requiring evidence.

gemini: **Verdict (Pilot Only — Narrow Concierge Wedge, Freeze Platform Rewrite):** Do **not** build the five-module global `IQ` suite or execute Section 14's 13-step infrastructure roadmap yet; execute **Appendix A ("Pilot Only")** with corrected unit economics (`€1,500` per study, not `€499`) and a narrower buyer (**tenant-side logistics consultants and 3PL solution-design teams** in Central Europe, not landlord-commissioned real-estate brokers). Sections 1–15 describe a multi-million-euro GIS/supply-chain consultancy platform (`LlamaSoft/Coupa Supply Chain Design` + `CoStar` + `Verisk Maplecroft`) disguised as a static web app upgrade, whereas Route Mapper today (`README.md`) is a client-side 490-node trunk graph without real road/rail geometry, accounts, or commercial data licences for several upstream feeds. **Strongest counterargument to "Pilot Only":** Concierge warehouse comparisons risk trapping the founder in low-leverage bespoke logistics consulting where every client demands custom constraints (milk runs, tiered carrier tariffs, shift rules) that never generalize into high-margin software — whereas shipping a narrow self-serve paid tool inside the existing traffic funnel (e.g., downloadable multi-corridor total-landed-cost + disruption risk pack for freight forwarders) tests software scalability faster with zero analyst hours.

gemini: **Answer 1 — Buyer:** **Best initial buyers:** (a) **3PL tender / solution-design teams** responding to 20–50 client warehousing RFPs per year (they already possess shipment origin-destination files, fleet/carrier rate cards, and dedicated budgets, and lose deals if slow), and (b) **independent tenant-rep supply-chain/logistics consultants** in CEE (Poland/Czechia/Slovakia). **Least attractive proposed buyers:** (a) **Single-manufacturer greenfield factory builders** (10-year purchase cycle, 9–18 month enterprise procurement/security review, zero recurring retention, massive E&O reliance liability), (b) **landlord-commissioned industrial real-estate brokers** (incentive conflict: paid % of headline rent, so rent-discount analyses actively hurt their commission), and (c) **€19/mo small trucking owner-operators** (completely separate product, high support/churn, zero synergy with global multimodal or capex buyers).

gemini: **Answer 2 — Build vs. Buy:** **Reproducible in 1 week by a competent internal engineer (Verified Fact):** A Python/TypeScript script calling OSRM/Valhalla or OpenRouteService on OSM extracts to build a site-to-postcode travel-time matrix, joined with Eurostat (`nama_10r_3gdp`, `lc_lci_lev`, `nrg_pc_205`), Copernicus 30 m DEM slope, and a discounted cash-flow (NPV/sensitivity) workbook in Excel or Streamlit. **What customers will still outsource:** (1) **Clean, defensible HGV reality** (40t truck legal routing with EU tachograph breaks, country-by-country CO₂/axle road tolls, weekend bans, and customs/border wait distributions), (2) **cross-border input normalization** (converting incompatible national flood, tax-aid, and wage-contribution rules across PL/CZ/SK/HU/RO/DE into one auditable schema with source dates), and (3) **client-ready, cited decision packs** that withstand CFO/board scrutiny on 48-hour RFP turnaround deadlines.

gemini: **Answer 3 — Competition:** (1) **Spreadsheet + routing API (PTV Developer / HERE Matrix / Google Routes):** Wins on flexibility, transparency, and low marginal cost (~€50–€200 API usage); Route Mapper loses whenever the analyst already has an Excel network template, unless Route Mapper automates toll + tachograph + multimodal corridor risk out of the box. (2) **Existing GIS / Network Design suites (`ArcGIS + Network Analyst`, `QGIS + Valhalla`, `Coupa/LLamasoft`, `AnyLogistix`, `PTV Visum/Map&Guide`):** Win on enterprise multi-echelon optimization, milk-run tour building, and certified HGV truck attributes; Route Mapper loses on deep VRP/inventory optimization, winning only if 10x faster to configure and 20x cheaper than €30k–€100k+/yr enterprise licences. (3) **Specialist advisers (`CBRE`, `JLL`, `Cushman & Wakefield`, `buckconsultants/BCI Global`):** Win on off-market parcel access, utility capacity letters, municipal incentive negotiation, and board sign-off insurance; Route Mapper loses completely on final greenfield site selection, and must position as **the adviser's pre-visit screening accelerator**, never their replacement.

gemini: **Answer 4 — Scope:** Sell **existing-warehouse network comparison first** (not truck owner-operator profitability). **First named customer archetype:** A **mid-sized Central European 3PL solution-design team or tenant-only logistics consultancy** operating across the Poland–Czechia–Germany–Slovakia industrial belt. **Cut three major features immediately:** (1) **Cut FleetProfit / owner-operator truck depreciation & AdBlue modules** (wrong persona; accept user-supplied `€/km + €/h + toll` or lane rate tables instead), (2) **Cut greenfield terrain/soil/water/dockyard/data-centre suitability & reverse H3 search** (eliminates 11 of 12 facility types and cadastre/zoning false positives), and (3) **Cut continuous site-monitoring subscriptions & AI conversational interface** until repeatable project pull is proven.

gemini: **Answer 5 — Data:** **Hardest inputs to obtain legally and consistently:** (1) **Confirmed parcel-level utility capacity & industrial zoning rights** (fragmented across thousands of municipal zoning portals and non-public DSO grid studies), (2) **actual contracted B2B carrier lane rates** (locked under strict customer–carrier NDAs), and (3) **certified commercial HGV bridge/weight/tunnel restriction & exact axle/CO₂ toll tables across Europe** (OSM `maxweight`/`hgv` tags are incomplete outside trunk roads; commercial datasets from HERE/PTV/TomTom carry stiff B2B licensing fees). **Useful report that survives without them:** A **Tenant-Supplied Rate & Postcode Coverage Study** across 3–6 existing leased warehouses using highway HGV travel-time matrices, published national motorway toll schedules, 3-digit postcode shipment weights, and explicit rent/volume/time break-even thresholds — placing gate restrictions and utility MVA in a structured landlord verification checklist.

gemini: **Answer 6 — Economics (Verified Recalculations of Sections 6 & 9 and Appendices B & C):** **(a) Section 6 recalculation:** Arithmetic of undiscounted sums is exact (`Wrocław €114M`, `Brno €128M`, `Debrecen €115M`, `Timișoara €115M`, `Košice €117M`), **but discounting at the stated `7%` rate (`PV factor = 7.02358`) reverses the winner** to **Timișoara (`€86.43M`) < Debrecen (`€87.02M`) < Wrocław (`€87.21M`) < Košice (`€88.72M`) < Brno (`€97.94M`)**; adding EU GBER regional investment aid (30%–50% eligible capex in RO/HU/eastern SK vs. lower ceilings) widens Timișoara/Debrecen's lead by another €4M–€8M, while terminal property value and FX/wage-inflation differentials are omitted. **(b) Section 9 recalculation:** Arithmetic holds (`€11,095.89` sea, `€4,438.36` rail, `€739.73` air; sea-to-rail break-even carrying rate in Appendix C = `3,000 × 365 / (500,000 × 27) = 8.111%`), **but double-counts physical storage + insurance** inside the `18%` warehouse carrying rate during ocean transit, ignores destination pallet-storage cost for arriving 27 days early, assumes an outlier `€500k` container value (at `€80k` cargo value and `18%`, sea is `€4,775` vs. rail `€6,710`), underprices 20t air freight by ~3x (`€18k` only covers ~6.7t at `$3.05/kg`), and ignores Russia/Belarus transit sanctions. **(c) Appendix B recalculation:** Arithmetic holds (`€139` vs. `€156`/trip; `€24,000/yr` net; `10,588.24` trips; `11.25 min`), **but omits HGV motorway tolls** (`€0.25/km × 144,000 extra km = €36,000/yr`), **EU tachograph fleet step-jumps** (`3,000 h` = ~1.6 extra trucks/drivers, violating "no change in fleet size"), **multi-drop tour consolidation** (3 drops/tour cuts extra warehouse stem trips to 4,000 and flips Site B to winning by `€112,000/yr`), and **inbound trunking + labor commute premiums**. **(d) Appendix C recalculation:** `€754 / (1 − 0.25) = €1,005.333...` (`€1,005.34` rounded up) and `€754 × 1.25 = €942.50` (`20.0%` margin) are exact; add corporate tax shields (lease opex vs. capex depreciation) and cube-out vs. weigh-out rules.

gemini: **Answer 7 — Geography:** A global 0–100 screening score implies false precision whenever **spatial resolution mismatches decision sensitivity**: (1) national Eurostat electricity/wage averages applied to local grid/commuter markets, (2) 90 m–1 km flood rasters or GDACS alert circles applied to site-level drainage/dyke protection, (3) straight-line or unvalidated OSM rural roads applied to 40t HGV gate access, and (4) sensor-sparse regions (`PEGELONLINE` below Budapest, unmonitored river basins, UCDP `where_prec > 3` drops) compared against dense US/EU feeds. **Withhold numerical rankings whenever:** any hard requirement is `Unverified`, upstream spatial resolution is coarser than regional/commuter scale without customer override, road edges lack HGV-routable verification, or parameter uncertainty overlaps candidate totals within `±5%` (outputting a **tie / verification shortlist** instead of a 1st/2nd rank).

gemini: **Answer 8 — Engineering:** **Keep in browser:** Interactive MapLibre candidate/catchment visualization, deterministic financial/NPV/threshold calculators, sensitivity sliders, local CSV postcode parsing (keeping confidential ship-to demand on the user's device), and printable/XLSX decision-pack export, while respecting the `925 kB` gzipped bundle gate (`README.md`). **Truly requires a backend/offline service (later):** HGV road matrix generation (Valhalla/PTV/HERE with secret API keys and multi-GB continent graphs), commercial-licensed datasets that cannot be shipped as raw public JSON in `dist/`, authenticated multi-user project storage, and versioned audit snapshots. **Smallest pre-backend test:** A local CLI script (`tools/`) + browser comparison view that ingests a 5-site × N-postcode travel-time/toll CSV generated offline for pilot clients and renders the interactive rent/volume/time break-even pack locally — zero server, zero database, zero auth rewrite.

gemini: **Answer 9 — Commercial Risk (30-Day Kill / Pivot Triggers):** Abandon or substantially pivot the warehouse-comparison wedge within 30 days if: (1) out of **15–20 targeted outreach conversations** with CEE tenant-rep logistics advisers and 3PL solution-design leads, **fewer than 3** will share even a past anonymized 3-digit postcode case (proving data/NDA friction or problem apathy is fatal), (2) advisers demonstrate they already produce good-enough travel-time/cost matrices in `<2 hours` using existing Excel + PTV/HERE tools and only care about **off-market building availability or landlord lease incentives**, or (3) **zero of five** qualified prospects after seeing a reconstructed past case will pay at least **€1,000–€1,500** for a live comparison (proving willingness-to-pay cannot cover B2B sales + analyst delivery cost).

gemini: **Answer 10 — Independent Verdict Summary & Top 5 Ranked Risks:** **Recommendation: Pilot Only** (concierge CEE warehouse comparison at `€1,500`/study for 3PL/tenant-rep advisers, strictly decoupling from the 13-step global platform build). **Top 5 Risks Ranked by Impact:** **(1) Problem/Channel Mismatch (Fatal):** Landlord-paid brokers don't want rent-discount math, while 3PLs may already have good-enough PTV/Excel templates. **(2) Negative Unit Economics at €499 (High):** Uncounted B2B CAC, NDA friction, data cleanup, and QA push €499 projects underwater. **(3) Omitted Trucking Physics Reversing Recommendations (High):** Missing EU motorway tolls, tachograph driver step-costs, and multi-drop stem logic can invert Site A vs. Site B in live client audits, destroying trust on contact. **(4) Commercial Data Licensing Contamination (High):** `IMF PortWatch`, `OpenSanctions`, `SSE CCFI`, `TeleGeography`, `CARTO`, and `ODbL` ShareAlike rules block commercial reuse of current static feeds without relicensing or clean separation. **(5) Scope & Brand Fragmentation (Medium-High):** Building 5 `IQ` sub-brands (colliding with `locationiq.com`), 12 facility models, and 12 pricing SKUs burns 12 months of engineering before proving €1 of repeatable demand.

gemini: **First Paid Offer & 30-Day Validation Plan:** **Offer:** *"CEE Warehouse Shortlist Stress-Test — €1,500 fixed fee, 48-hour turnaround: send 3–6 candidate warehouse addresses, asking rents/service charges, and a 3-digit postcode outbound/inbound volume table; receive an HGV toll-and-tachograph-adjusted annual cost comparison, 4h/8h order-SLA coverage breakdown, exact rent/volume/fleet-step break-even thresholds, an editable audit workbook, and a landlord/carrier verification checklist."* **Days 1–7:** Clear commercial licensing check on pilot routing/toll sources; build a lightweight offline HGV matrix + toll + milk-run/FTL Excel/browser calculator; contact 20 CEE 3PL solution-design leads and tenant-rep logistics consultants. **Days 8–15:** Run 8–10 discovery interviews; collect 3 completed historical site comparisons using a 3-digit postcode template (no PII/NDA blocker). **Days 16–22:** Blind-reconstruct all 3 historical cases (including HGV tolls, tachograph shift steps, and sensitivity thresholds) and review discrepancies live with each adviser. **Days 23–30:** Pitch paid `€1,500` stress-tests on active live RFPs; require **≥2 paid orders** and **≤3 analyst hours per delivery** before writing a single line of persistent backend or multi-tenant platform code.

gemini: **Claims Still Requiring Evidence (Verification Checklist):** (1) **IMF PortWatch commercial rights:** Obtain written confirmation from `copyright@imf.org` on whether derived port/chokepoint metrics may appear in paid reports (currently unverified blocker). (2) **OpenSanctions, SSE CCFI, TeleGeography & CARTO terms:** Confirm commercial licensing fees vs. stripping those layers from paid deliverables. (3) **ODbL boundary check:** Verify that any OSM-routed travel-time/distance matrix delivered in a client spreadsheet qualifies as a Produced Work or cleanly separated Collective Database rather than triggering ShareAlike on proprietary rate tables. (4) **HGV toll & restriction accuracy:** Benchmark open Valhalla/ORS truck profiles + public national toll tables (`LKW-Maut`, `e-TOLL`, `HU-GO`, `MYTO CZ`) against a commercial benchmark (`PTV` / `HERE`) on 20 real CEE lanes to measure travel-time and toll error. (5) **Adviser willingness to pay & workflow time:** Empirically measure how long 3PL/tenant-rep analysts currently spend per shortlist, who signs off on `€1,500` external study spend, and how often multi-drop milk runs vs. FTL linehauls govern their warehouse moves.

opus: **Verdict: pilot only.** I agree with Gemini on direction, but not on all of its evidence. Test one thing: will a logistics consultant or 3PL pay for a comparison of 3–6 existing warehouses that shows exactly what would change the answer? The present app helps as a public demo and for long-distance routes. It is not yet the engine for this report, because it has no road routing and none of our five example cities. **Strongest argument against me:** the pilot barely uses what is already built, so it may prove that you can sell consulting, not that Route Mapper is a business. That is why I would run a small second test beside it: the cargo-value threshold, which uses the existing engine directly.

opus: **Short answers to the ten questions.** (1) **Buyer:** 3PL solution-design teams first; least attractive is a manufacturer building one factory every ten years. (2) **Build or buy:** an engineer can copy the map and formulas; customers may pay for checked inputs, speed and a report they can defend. (3) **Competition:** we lose to a spreadsheet plus a routing service whenever the analyst already has a template, so ask to see it. (4) **Scope:** warehouse comparison first; cut fleet management, reverse search and monitoring subscriptions. (5) **Data:** real carrier rates are hardest; without them, report hours, kilometres and break-even values. (6) **Economics:** see my notes in sections 6, 8 and 9 and Appendices B and G. (7) **Geography:** give no ranking when ranges overlap or a hard requirement is unverified. (8) **Engineering:** browser plus CSV now; a backend only for secrets, licensed data or saved customer work. (9) **Stop signal:** nobody shares a past case, or nobody pays after seeing one reconstructed. (10) **Verdict:** pilot only.

opus: **Top five risks, by impact.** (1) The buyer's current spreadsheet is good enough. (2) One absurd result, such as the Arctic route, destroys trust in a demo. (3) Every project becomes custom consulting. (4) Data is used commercially without permission. (5) Months go into the platform before the first sale.

opus: **Next 30 days.** Week 1: fix the trust problems and contact 20 people. Weeks 2–3: hold 8–10 interviews and reconstruct up to three past cases blind. Week 4: offer five paid comparisons at €1,500. **Continue** with two paid orders. **Rethink** with one. **Stop this version** with none. These are practical cut-offs, not statistics.

opus: **Still unproven.** Willingness to pay, the €1,500 price, how long analysts take today, subsidy eligibility, trademark conflicts, IMF permission for PortWatch, and the accuracy of open truck routing against a commercial service. I checked the maths, the repo and the engine results; I did not check these.

---

## 16. PHORA — The economics of movement

**Updated decision, 24 December 2026:** build one transport cost engine and use it to answer two questions: **“Is this job profitable?”** and **“Where should we put our next warehouse or transit station?”** This order supersedes section 14 and the reviewers' warehouse-first recommendation.

**Licensing resolved.** The project owner confirms that business agreements cover commercial resale of all current APIs and collected data. Earlier licensing concerns are historical review notes, not launch blockers. Customer-supplied addresses, rates and invoices remain confidential and separate from the resale agreements.

| Product | Role | First decision |
|---|---|---|
| **PHORA Transport** | First paid product for small transport companies | Accept, decline or reprice a job based on full trip cost and target margin. |
| **PHORA Locate** | Second paid product for logistics operators and advisers | Search a region for warehouse, transit station, cross-dock or depot locations using the same trip costs. |
| **PHORA Atlas** | Free interactive map, today's Route Mapper | Explore routes and conditions before running a commercial analysis. |
| **PHORA Intelligence** | Future data and analytics services | Defer until customers request integrations. |

The domain, website and sales materials come later. PHORA is the chosen name (decided 25 December 2026), a product of A.S.T.R.A. s.r.o. alongside NYX, STYX, ION, AURA and NEXUX. Trademark clearance is still open and is a separate question from data licensing.

opus: [Name decided: PHORA] Replaces Vectora, which two logistics companies already use (see the next comment). *Phora* is Greek for carrying, motion and payment ([source](https://www.wiktionary.com/wiki/%CF%86%CE%BF%CF%81%CE%AC)). A web search found no logistics company with this name; the closest was Phora Group, a US business software company. Still to do: search the EU, UK and US trademark registers in classes 9, 39 and 42, register a domain, and check whether people who hear the name write "Fora".

opus: [Name: do not use Vectora yet] Two companies in the same industry already use it: **Vectora Transportation**, a US trucking and logistics provider ([source](https://www.linkedin.com/company/vectora-transportation)), and **Vectora Logistics**, a UK freight forwarder ([source](https://www.vectoralogistics.com/)). "Vectora Transport" is almost identical to the first. That means confused customers, poor search results and a real risk of a trademark dispute. My search found no trademark record, but it was a web search, not a check of the EUIPO, UK or US registers. Before buying a domain, search those registers for Vectora and similar names (Vector, Vectra) in classes 9, 39 and 42. My recommendation is to choose another name and keep Route Mapper as the working title until then.

opus: [Names inside the brand] Four product names are too many for zero customers. Use one brand and plain descriptions: "trip calculator", "site comparison", "free map". Don't name Intelligence until it exists. In English, "transit station" usually means a passenger station; write "cross-dock" or "transit depot". "The economics of movement" is elegant but tells a haulier nothing. Something like "Know if the job pays before you accept it" does.

opus: [Licensing] I take the owner's confirmation as the decision, so this is no longer a blocker. Two loose ends: the README and the in-app credits still describe OpenSanctions as CC-BY, so update them to match the actual agreement. Also check that the agreements allow raw data to sit in a **public** GitHub repo, which is different from resale. New sources, such as tolls, truck routing and diesel prices by country, are not "current APIs" and need their own check.

### What the reviewers agreed on before the priority change

The original pilot proposal in Appendices A–H, Gemini and Claude Opus converge on the following. The price, time limits and engineering order below are proposed experiments, not customer commitments.

| Agreement | Practical consequence |
|---|---|
| Sell a decision, not access to a map. | Deliver a shortlist, reasons, break-even values and an editable calculation. An adviser should be able to defend it to a client. |
| Start with one building choice, not worldwide industrial development. | Compare existing warehouses against the same demand. Do not claim to find available land, approve a site or redesign an entire distribution network. |
| The real competitor is an analyst with Excel and a routing service. | Ask to see the workbook. Measure what we improve: time, a missed constraint, a negotiation threshold or a changed shortlist. |
| The current graph is useful for corridors, not truck access to a loading gate. | Start with an approved truck travel-time, distance and toll matrix. Never substitute straight-line estimates for missing road data. |
| A close result is useful if it tells the buyer what to verify. | Show ranges and switching points. Mark hard requirements pass, fail or unverified. No overall score or forced winner. |
| Validate demand before infrastructure. | Use local files and a workbook or browser calculation. Defer accounts, a database, worldwide road routing, reverse search, fleet management and subscriptions. |

**The reviewers narrowed the buyer further:** start with solution-design teams at third-party logistics providers (3PLs) and independent consultants advising tenants in Poland, Czechia, Slovakia and neighbouring markets. They may already have the shipment data and a live tender deadline. Check who controls the budget. A landlord-paid broker may have conflicting incentives, and a factory owner choosing one site in a decade is a poor test of repeat demand.

### What the proposal missed, and where the reviews differed

1. **A paid study is not proof of a software business.** Both reviewers flagged the risk of bespoke consulting. Record which inputs, formulas and outputs transfer unchanged to the next case. If every buyer needs a new model, price it as consulting or narrow the offer. Don't automate it just because someone paid once.
2. **The archive is neither exclusive nor a climate record.** Public builds and Git history already distribute snapshots. At review time the compact hazard history covered about four months, not a complete annual cycle. Report coverage gaps and source changes. The stronger long-term asset is permission to compare estimates with actual invoices, travel times and outcomes.
3. **The operating model matters more than another map layer.** Ask whether counts mean orders, drops, tours or dedicated round trips. Check inbound as well as outbound flows, empty returns, weight and volume limits, direction-specific tolls, driver breaks, shifts, receiving hours and spare capacity. A multi-stop tour is not several independent round trips. Use the actual duty window, not a universal percentage adjustment.
4. **The building may fail before cost matters.** Verify the freight entrance, yard space, dock doors, vehicle limits, night access and required capacity. Proximity to a road or substation does not establish access or supply. Ask whether other depots stay fixed. If demand must be reassigned across several depots, the single-site comparison cannot answer the question.
5. **Small errors can outweigh the result.** In Appendix B, A leads by €24,000 over 12,000 trips. Just **€2 extra per trip at A** erases the lead; a toll paid only by B widens it. B's extra 3,000 hours already cost €96,000 in the table. Add only incremental capacity costs not already counted. Don't describe every omitted cost as a reversal.
6. **The investment horizon changes the answer.** In section 6, at 7% with flat annual costs paid at year-end, ten-year present costs are €86.43M for Timișoara, €87.02M for Debrecen and €87.21M for Wrocław. The three are within 1%. Wrocław edges ahead of Timișoara in year 13, by only about €14,000. Show that sensitivity, not an unconditional recommendation. Exclude unverified subsidies and label preliminary comparisons pre-tax.
7. **Some review claims still need evidence.** Do not assume a universal truck-routing error, that a faster shipment creates storage charges or that every rail transit is prohibited. Verify the specific lane, contract and cargo. Neither reviewer established that a buyer will pay €1,500 or that a 48-hour turnaround is repeatable.

opus: [Small correction] On point 6, Wrocław's year-13 lead over Timișoara is about €14,600, so "about €15,000" is closer. The conclusion is the same: a tie.

### Fix first: protect trust before showing a live route

These are proposed fixes, not changes already made. Keep the paid study independent of the public demo so that an unrelated feed does not hold up interviews.

| Priority | Fix | Acceptance check |
|---|---|---|
| P0 — truck route accuracy | Validate distances, elapsed time, vehicle restrictions and tolls against completed trips. | Show the source and date. Use operator-provided values when available; never present corridor estimates as verified truck routes. |
| P0 — implausible cheapest route | Reproduce Opus's Shanghai → Warsaw, 20 t, 1 August 2027 example with fixed feed inputs. Make the Northern Sea Route an explicit scenario rather than a default commercial recommendation while access and costs remain unverified. | The default comparison no longer silently selects the Arctic shortcut. An explicit scenario identifies missing operating assumptions. Test a winter date too. |
| P0 — route eligibility | Flag Russia/Belarus rail transit for independent compliance and carrier checks. Existing air and truck restrictions are not rail clearance. | An affected option cannot appear as verified or bookable. An unaffected route gets no blanket warning. |
| P0 — price transparency | Reconcile the route card with the actual itinerary and model. Show shipment size, currency, pricing unit, included fees and rate date. | The displayed total matches its components. Charge canal tolls only on the relevant path and only once. Missing cost is not zero. |
| P0 — confidential inputs | Agree on permitted use, retention and deletion before accepting data. Use aggregated destination zones, suppress identifiable sparse rows and keep files out of Git, public builds and unapproved services. | Run a sample locally without transmitting customer rows or addresses. A postcode prefix alone is not proof of anonymity. |

opus: [Five P0s means no priority] Split them by what they block. **Before any customer sends data:** confidential inputs. **Before the calculator gives a quote:** price transparency and truck accuracy. With operator-supplied kilometres and tolls, truck accuracy starts as a comparison with real trips, not a routing project. **Before showing the public map to a prospect:** the Arctic route and Russia/Belarus rail. Those two do not affect a truck calculator at all, so they should not delay it.

### Implement first: PHORA Transport

Start with one vehicle, one job and the return leg. Let the operator check a completed trip before trusting a new quote.

1. **Vehicle costs:** fuel consumption and prices, tyres, maintenance, insurance and annual mileage. Allocate ownership costs consistently: do not charge both lease payments and depreciation for the same vehicle.
2. **Trip costs:** loaded and empty kilometres, driver time, waiting, mandatory breaks, tolls, parking and ferries. Separate a confirmed backhaul from a possible one.
3. **Decision:** show the offered rate, itemized cost, profit, margin, profit per kilometre and hour, and minimum quote at the target margin. For €754 full cost and a 25% margin, the minimum cent-rounded quote is €1,005.34, not €942.50.
4. **Validation:** reconcile estimates with actual trip records. Compare routes by profit, not just distance. Reuse the same calculation for every lane in PHORA Locate.

opus: [Transport first: good reason, crowded market] I accept the new order. Hauliers make this decision often, so you learn in weeks instead of years, and real trips give you the calibration data I called the best moat. But the planned feature list already exists. [Logist Calculator](https://logistcalculator.com/) shows fuel, tolls, driver and vehicle costs, then profit and margin for an offered rate. [TruckTMS](https://trucktms.eu/en/tools/cost-per-km-calculator) gives a minimum price for a target margin. [RouteCalc](https://routecalc.eu/product/) covers tolls in 49 countries, with a paid tier listed from €14.99. A better-looking calculator is not enough. Try all three before writing code.

opus: [What could be different] Learning from the haulier's own finished trips: "On this lane you usually wait 2.5 h longer and earn €90 less than you quoted" (illustrative). A generic calculator cannot say that. So step 4, Validation, is the product, and steps 1–3 are only the entry ticket.

opus: [Show two prices, not one] A single minimum quote will give bad advice. If the truck would otherwise drive home empty, a job below full cost can still be worth taking. Show (1) the **walk-away price**, which covers only the extra cost of this job, and (2) the **target price**, which covers full cost plus margin: €1,005.34 in the example. Warn when too many jobs fall between the two, because then fixed costs are not being paid.

### Implement second: PHORA Locate

**Start with demand, not a list of addresses.** Define the search area, facility type, origins, destinations, shipment volumes, delivery windows and hard constraints. Evaluate candidate zones using truck travel times and PHORA Transport's cost model. Map annual inbound and outbound cost, service coverage and the constraints that remove a zone from consideration. A promising zone does not establish that a suitable parcel is available.

**Validate the search with a shortlist.** Compare 3–6 actual buildings in promising zones using a local CSV and the Appendix B workbook. This checks whether regional results hold up at the gate; it does not replace reverse search.

1. **Intake:** site ID, gate, occupancy cost including service charges, destination zone, direction, annual trips, delivery window, vehicle profile, kilometres, elapsed time, tolls, source and date. Use a comparable carrier quote **or** customer-supplied distance and time rates plus uncovered charges. Identify return legs explicitly.
2. **Validation:** reject duplicate lanes and inconsistent units. Show missing site–zone pairs and the share of demand they represent. Compare the same demand across candidates; otherwise a site missing its most expensive lanes can look cheapest. Without defensible rates, report distance, time and break-even rates instead of invented savings.
3. **Calculation:** compare annual occupancy plus transport, demand reachable within the agreed windows, and break-even rent, trips and travel time. Run low, base and high cases. Withhold a winner when ranges overlap or a mandatory fact is unresolved. Exclude failed sites with reasons.
4. **Output:** one decision page, an editable audit workbook, source dates, assumptions, exclusions and a landlord/carrier checklist. Test against Appendix B: €139 versus €156 per trip, A ahead by €24,000, B's break-even rent €696,000, approximately 10,588 trips and 11.25 extra minutes. Also test a missing lane, a toll already included in a quote and an unverified gate.

**Later option — cargo-value break-even.** This measures the shipper's financing cost, not the carrier's profit. Keep it separate from the first PHORA Transport quote.

For two comparable routes where the faster one costs more, ask for cargo value and the annual rate applicable **during financed transit**. Show the cost difference and the point where the faster route pays for itself:

```text
Break-even cargo value = extra freight × 365 / (annual rate × financed days saved)
```

Section 9's €3,000 premium and 27 days saved imply **€225,309 at 18%** or **€405,556 at 10%**. If no financed time is saved or the rate is zero, there is no carrying-cost saving. If the faster option is already cheaper, say so. Compare equivalent shipment units, avoid charging insurance or financing twice, and label the result “among evaluated routes.” Ask users to try their own rates and record whether the threshold changed a real choice.

opus: [Locate] Right to put it second, and right to start from demand. Keep the region search manual in the first version: 3–6 zones chosen with the customer. One caution on reusing Transport's costs: a small haulier's cost per km is not what a 3PL pays its carriers. Share the formula, but let each customer enter their own rates. Moving cargo value to later also makes sense, since it serves shippers, not hauliers.

### First 30 days: validate PHORA Transport

| When | Action | Evidence to collect |
|---|---|---|
| Days 1–7 | Ask small operators to walk through their last accepted and rejected jobs. | Current quote calculation, missing costs, return assumptions and time spent. |
| Days 8–15 | Build the single-trip calculator using operator-supplied distances, times and rates. | Reconcile the cost breakdown with completed jobs, including an empty return and a delayed unloading. |
| Days 16–22 | Compare predicted and actual results on 20 representative lanes where records are available. | Record errors in distance, hours, tolls and profit separately, especially any job that changes from profit to loss. |
| Days 23–30 | Test the calculator on live quotes and offer a paid pilot in the €19–79/month range. | Track repeat use, changed quotes, payments and support time. Treat prices as hypotheses. |

Prioritize errors that reverse a quote decision. Once operators can reproduce their costs, test whether the same model can compare candidate zones without custom formulas for each site.

opus: [This test has no stop rule] Locate has clear continue / rethink / stop rules; Transport, the first product, has none. Proposed: talk to 15 hauliers and get 5 to test. **Continue** if 3 use it for at least 5 real quotes each in a week and 2 pay. **Rethink** if they like it but return to Excel. **Stop** if nobody pays, or if existing tools already satisfy them. Choose one vehicle type and one country first, for example 40-tonne trucks based in Poland. Vans have different driving-time and toll rules.

opus: [Test live quotes earlier] Days 23–30 are too late. Start in week 1 with a spreadsheet and sit beside someone pricing real jobs. If the answer takes longer than their phone call, they will not use it. Also expect old trip records to be incomplete, so 20 usable lanes in one week is optimistic.

opus: [Price check] At €19/month, one customer pays €228 a year. Two hours of sales and support at €60 already uses more than six months of that. So €19 works only if people sign up without help. With hands-on onboarding, test €49–79, or a price per truck.

### PHORA Locate: separate pilot after the cost engine is validated

**Offer to test:** “Send 3–6 existing warehouse options, rents and aggregated shipment volumes. We'll compare annual cost and delivery coverage, identify the rent or volume that changes the shortlist, and give you the editable calculations and checks to make before a visit.” Quote **€1,500 fixed** for a defined case. Target 48 hours **after** complete, validated inputs; measure it before guaranteeing it.

| When | Action | Evidence to collect |
|---|---|---|
| Days 1–7 | Prepare a sample search area, demand template and one-page comparison. Contact 20 targeted buyers. | Who owns the decision, who can share data, who approves spend and when the next tender closes. |
| Days 8–15 | Hold 8–10 interviews. Ask for three completed cases with the chosen building hidden. Watch the current spreadsheet process. | Baseline analyst hours, missing data, existing tools and whether the problem is really transport cost rather than building availability. |
| Days 16–22 | Reconstruct up to three cases. Freeze inputs, prediction, assumptions and model version before revealing the outcome. Review disagreements with the analyst. | Material errors, decisions changed, time saved, reusable steps and checks still requiring a human. A different historical winner is a reason to investigate, not to tune retrospectively. |
| Days 23–30 | Present the reconstruction and quote five qualified buyers for live work. Track objections, orders and delivery effort. | Actual payment, not compliments. Separate sales, intake, cleaning, analysis, quality checks, revisions and data fees. |

**Why not €499?** At five sales hours plus six delivery hours at €60/hour and €50 data costs, the assumed cost is €710. A €499 job loses €211; €1,500 leaves €790 before overhead. Include unsuccessful sales time per won job. These are assumptions to replace with recorded hours, not a forecast.

### PHORA Locate: decide whether the comparison service pays for itself

- **Continue the pilot:** at least two of five qualified offers become paid orders. Before automating, show that the same model works across cases and target no more than three analyst hours per repeat delivery. If routing is the bottleneck, benchmark travel times, tolls and restrictions against trusted truck routes on 20 representative lanes before replacing supplied matrices.
- **Rethink:** one order, excessive customization or expensive data cleanup. Identify whether the obstacle is trust, scope, data access, price or a different customer problem. Two expensive bespoke jobs justify consulting revenue, not a platform rewrite.
- **Stop or change this offer:** no paid orders after five qualified offers, fewer than three usable past cases after 15–20 relevant conversations, or buyers already do the job well in under two hours and value something else. If outreach never reached those counts, label the test incomplete rather than claiming rejection.
- **Only then expand:** automate the most repeated paid task. Add private services only for a demonstrated need such as protected data, credentials or saved work. Test a dated re-check before lease signature, tender or renewal before proposing a subscription. Ask separately for permission to compare predictions with actual invoices.

**PHORA's first test is whether a small carrier can confidently price the next job. Its second is whether those same costs reveal a better location for the next warehouse or transit station.**

opus: **My priorities, in order.** (1) Clear or replace the name; spend nothing on branding before that. (2) Try the three competing calculators and write one sentence on why a haulier would switch. (3) Sit with 5 hauliers pricing live jobs, using a spreadsheet. (4) Build the single-trip calculator with the two prices and predicted-versus-actual tracking. (5) Get two paying users. (6) Only then start the Locate pilot. Fix the Arctic route and Russia rail warnings before showing the public map to anyone commercial.

opus: **Verdict on section 16: a clear improvement, with two open problems.** One cost engine with two uses is a much stronger plan than five products. The open problems are the name and the lack of a reason to switch from existing calculators. **What would change my mind on Transport first:** if none of the 5 hauliers has a pricing problem they would pay to fix, go back to the €1,500 site comparison, where one sale equals more than six years of a €19 subscription.

---

## 17. PHORA technical plan

**Written by Claude Opus, 25 December 2026, for review.** This turns section 16 into a build plan. It is based on reading the Route Mapper code, not only its README. Phases end when their evidence is in, not on a date. Nothing below is built yet.

### 17.0 Status on 25 December 2026

**Decision:** everything is built in Route Mapper for now and moves to a private `phora` repository later. This replaces every mention below of a separate repository from the start. The code is in `src/phora/` and imports nothing from the map, so it can be moved as one folder.

| Part | Status |
|---|---|
| Phase 0: Arctic opt-in, Russia/Belarus rail warning, price parts, OpenSanctions wording | Built |
| Phase 0: what stays public, licence file | **Your decision** |
| Phase 1: cost engine, driving hours, one-trip workbook | Built; workbook and engine agree to the cent in Excel |
| Phase 2: vehicles, two prices, trip feedback, corrections, offline use, export, English-only interface | Built |
| Phase 2: self-service payment | Not built: needs a payment provider account |
| Phase 3: diesel feed, CZK and PLN rates | Built |
| Phase 3: accounts, sync, billing, paid routing | Not built: needs hosting, contracts and API keys |
| Phase 4: CSV import, comparison, break-even, workbook | Built |
| Phase 5: Valhalla, region search, fuel-card import | Not built: needs a routing server, and real fuel-card files |
| Cargo-value break-even | Built, on the map's route list |

**Checks still needed from people:** real hauliers for the numbers.

### 17.1 The plan in short

1. **Build one new thing first: a truck cost engine.** Route Mapper's cost model cannot do this job (see 17.2).
2. **Keep PHORA in a new private repository.** Route Mapper stays public as the free map (PHORA Atlas).
3. **Start without a server.** The first version runs in the browser and keeps customer data on the customer's device.
4. **Add a backend only when paying users need** accounts, sharing or paid routing.
5. **Reuse the same engine for PHORA Locate** once hauliers confirm its numbers.

### 17.2 What Route Mapper gives us

| Existing part | Use in PHORA | Verdict |
|---|---|---|
| Truck cost in `graph.ts` and `costs.config.json` | Average €/km with a distance taper, a hub fee and a 1.3 detour factor. It has no vehicle, driver, toll or empty-kilometre costs, and merges everything into one `eur` per leg. | **Do not reuse.** Write a new engine. |
| Truck legs in `truckEdges.json` | City-to-city estimates, not roads | **Do not use for quotes.** |
| `marketRates.ts` and its feed | Moves a rate with the diesel price and ignores prices older than 45 days | **Reuse the method.** Its diesel series is US retail, so add European prices. |
| `tools/lib/http.mjs` | Retries, timeouts and readable errors | **Copy.** Change the User-Agent, which names the public repo. |
| `refreshSource.mjs`, `feedStatus.json` | Keeps the last good data and says why a source failed | **Reuse the idea.** The code is written for hazard zones that expire in 24 hours. |
| `validateData.mjs` and the CI workflow | Blocks bad data, vulnerable packages, failing tests and oversized bundles | **Copy the approach.** |
| MapLibre map, `settings.ts`, `legRounding.ts` | Map, currency and units, breakdowns that add up to the total | **Copy and trim.** |
| Hazard, border and restriction data | Warnings beside a quote, never a hidden price change | **Reuse later, as notes.** Live border waits currently cover little of Europe. |
| `pathfinder.ts` (Dijkstra) | Long-distance sea, rail and air comparison | **Atlas only**, and the later cargo-value tool. |
| `h3-js` (already a dev dependency) | Grid cells for the Locate region search | **Reuse in phase 5.** |

**In short:** we reuse the data discipline, map and tooling. The part customers pay for is new.

### 17.3 Structure

```text
routemapper (public)              phora (new, private)
  free map = PHORA Atlas            packages/cost       pure TypeScript, no network
  hazard, market, border feeds      packages/hours      EU driving and rest rules
        │                           packages/routing    manual │ paid API │ Valhalla
        │ copied at a pinned        packages/learn      predicted vs actual
        │ commit, validated         packages/locate     site comparison
        └──────────────────────►    apps/transport      haulier app
                                    apps/locate         analyst tool
                                    apps/api            phase 3 onwards
                                    tools/feeds         diesel, toll tables
```

- **One rule keeps this simple:** `packages/cost` takes numbers in and gives numbers out. It has no network, clock or storage, so the app, the API, the spreadsheet check and Locate all get the same answer.
- PHORA does not load the Route Mapper graph, so the 925 kB bundle limit does not affect it.

| Layer | Choice | Why |
|---|---|---|
| Language and UI | TypeScript, React, Vite, Vitest, Playwright | Same as Route Mapper |
| Phone use | Installable web app that works offline | Dispatchers quote by phone; no app store needed |
| Local storage | IndexedDB, with export to a file | Customer data stays on the device |
| Backend (phase 3) | Cloud Run and PostgreSQL with PostGIS, in an EU region | A.S.T.R.A. already works on Google Cloud; PostGIS serves Locate |
| Sign-in (phase 3) | Firebase Authentication | The nyxprotocol.cloud site already loads Firebase |
| Infrastructure | Terraform | Already used for NYX |

AURA can turn well-defined issues in this plan into pull requests. A person must still review any change to the cost formulas.

### 17.4 The cost engine

**Every number carries its origin.** This implements section 12 and the cost rules in Appendix C.

```ts
type Status = "quoted" | "modelled" | "overridden" | "excluded" | "unknown";

interface Figure {
  value: number | null;   // null when unknown, never 0
  unit: "money" | "money/km" | "money/h" | "money/day" | "km" | "h" | "l/100km";
  currency?: "EUR" | "CZK" | "PLN";  // required for every money unit
  status: Status;
  source: string;         // "driver", "invoice", "EU oil bulletin"
  observedAt: string;
}
```

**Calculation**

```text
distance cost = km × (fuel + AdBlue + tyres + maintenance), loaded and empty separately
time cost     = paid driver hours × hourly cost
trip charges  = tolls + ferry + parking + other
fixed cost    = days used × (lease OR depreciation and interest, + insurance + overhead) per day

full cost     = distance + time + trip charges + fixed
walk-away     = cash cost with this job − cash cost of what the truck would do otherwise
target price  = full cost ÷ (1 − target margin), rounded up to the cent
```

The walk-away price needs an honest alternative: *drive home empty*, *wait*, or *take another job*. The app asks for it and runs the same calculation twice.

**Worked example (illustrative): a return load.** Diesel €1.40/l, 24 l/100 km empty and 30 loaded, €0.10/km wear, €0.20/km tolls, driver €22/h, fixed cost €150/day.

| | Drive home empty | Take the job |
|---|---:|---:|
| Kilometres | 600 empty | 40 empty + 620 loaded |
| Paid hours, days used | 9.5 h, 1 day | 14 h, 2 days |
| Fuel | €201.60 | €273.84 |
| Wear and tolls | €180.00 | €198.00 |
| Driver | €209.00 | €308.00 |
| **Cash cost** | **€590.60** | **€779.84** |
| Fixed cost | €150.00 | €300.00 |
| **Full cost** | **€740.60** | **€1,079.84** |

- **Walk-away price: €189.24.** Below this, driving home empty is better.
- **If the extra day could be sold to someone else: €339.24.** Show this too, because the job uses a second day.
- **Target price at a 10% margin: €1,199.83.**
- An offer of €700 is worth taking here, but it does not pay the truck's full cost. The app says both.

**Rules enforced in code**

- An unknown cost makes the result "incomplete" and is named on screen. It is never treated as €0.
- Lease and depreciation cannot both be active for one vehicle.
- A toll already included in a carrier's rate cannot be added again.
- Money is stored in whole cents (haléře, grosze) with its currency. Amounts are net of VAT unless marked otherwise.
- Different currencies are never added directly. Each quote saves the exchange rate and date it used. The current feed has only euro to dollar, so add CZK and PLN from the same ECB source.
- A possible return load is never counted as a booked one.

**Driving hours.** `packages/hours` turns driving time into elapsed time: a 45-minute break after 4.5 h, the daily and weekly driving limits, and daily rest. Start with 40-tonne trucks and one driver. Vans above 2.5 t in international transport have also been covered [since 1 July 2026](https://www.ela.europa.eu/sk/node/1932), so they need their own profile. Check every limit against the [consolidated regulation](https://eur-lex.europa.eu/eli/reg/2006/561/2024-12-31/eng) before coding. Weekend truck bans come later as warnings.

### 17.5 Distances, tolls and fuel

**Route Mapper priority:** global disruption monitoring, not turn-by-turn
navigation. [The disruption monitor](./README.md#disruption-monitor) separates
hazards, measured delays, standing rules and verified closure notices. Towns
and pins are places to investigate, not promises of local road access.
The providers below are optional for PHORA cost estimates, not prerequisites
for monitoring or comparing corridors.

The [Asia–Europe early-warning pilot](./README.md#early-warnings-asiaeurope-pilot)
compares container flows with seasonal and weekday history, reads dated
operator notices, and tracks lead time and false alarms. Test the warnings
against independent confirmations before using them as commercial predictions.

`packages/routing` has one interface and three providers, added in this order:

| Provider | Gives | When |
|---|---|---|
| **Manual** | The haulier types km, hours and tolls from the tool they already use | Phases 1 and 2 |
| **Paid truck API** | Truck route, time and tolls. HERE is one candidate: it returns [truck tolls by weight and emission class](https://docs.here.com/routing/docs/toll-costs) | Phase 3 |
| **Self-hosted Valhalla** | Many truck times and distances at low marginal cost. Plan for separate toll tables, since I did not confirm any toll-price support | Phase 5, for Locate |

**Check the storage terms before signing.** HERE's [2020 platform terms](https://legal.here.com/terms/here-platform/terms-2020) limit storing results outside its platform to 30 days. I did not find the current version. That limit would conflict with keeping a long history of predictions. Either negotiate storage rights, or keep only the values the haulier confirmed or measured. Ask PTV and others the same question.

**Tolls by country:** Slovakia, Czechia and Poland each run their own truck toll system. Until a routing provider is tested, the haulier enters tolls from invoices. Check each country on real trips before showing an automatic figure.

**Diesel:** read the European Commission's [Weekly Oil Bulletin](https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en), which has prices per EU country with and without taxes. Its notices allow reuse with credit. Pump prices are only a default; the haulier's own fuel-card price replaces them.

### 17.6 Learning from finished trips: the reason to pay

Existing calculators already show cost and margin. PHORA's difference is comparing its estimate with what happened.

1. **Freeze the quote.** Save inputs, result and engine version. Never edit a past prediction.
2. **Ask for five actual values:** kilometres, hours, waiting, tolls and fuel. Target under one minute. Fuel-card or telematics import comes later.
3. **Show the difference by cause:** distance, waiting, tolls, fuel, price.
4. **Suggest a correction** once a lane, customer or vehicle has at least 5 finished trips. Use the median, show the number of trips, and let the haulier accept or refuse.
5. **Keep it explainable.** No machine learning until there is enough data to beat the median on trips it has not seen.

> "Unloading at this customer took 2.5 h longer than planned on 6 of 8 trips. Add €55 to your next quote?" *(illustrative: 2.5 h × €22)*

Data stays separate for each customer. Combining data across hauliers needs explicit opt-in and is not a condition of use.

### 17.7 PHORA Locate on the same engine

- **Input:** 3–6 sites, demand by zone, annual trips, delivery windows, rents, and a CSV of km, hours and tolls. Each customer uses their own rates.
- **Check first:** reject duplicate lanes and mixed units. List missing site–zone pairs and the share of demand affected. Ask whether counts are drops, tours or round trips.
- **Calculate:** annual rent plus transport, demand served on time, and break-even rent, trips and minutes, in low, base and high cases.
- **Decide honestly:** show "too close to call" when ranges overlap. Requirements are pass, fail or unverified. No single score.
- **Output:** one decision page, an Excel workbook with live formulas, and a checklist for the landlord and carrier.
- **Region search, later:** H3 cells, one routing run per demand zone rather than per pair, then exact routes for the best few. It says where to look, not which land is available.

**Cargo-value break-even** stays a small separate tool on Atlas, using the formula in section 16. It serves shippers, not hauliers.

### 17.8 Data and security

| Table (phase 3) | Holds |
|---|---|
| `organisation`, `member` | Customer company and its users |
| `vehicle`, `vehicle_cost` | Costs with a valid-from date, so old quotes keep old rates |
| `quote`, `quote_line` | Frozen inputs, figures with status and source, engine version |
| `trip_actual` | What really happened |
| `correction` | Suggested and accepted adjustments |
| `site_project`, `site`, `demand_zone`, `lane` | PHORA Locate |
| `source_record` | Source, licence, retrieval date and validity |

- Separate customers with PostgreSQL row-level security, and test that one customer cannot read another's rows.
- Agree on purpose, retention and deletion before accepting any file. Build export and delete before the first hosted customer.
- Keep customer data out of Git, logs, analytics and test fixtures.
- Keep API keys on the server in Secret Manager. A paid routing request sends addresses to that provider, so say so and list it in the contract.
- Backups are only real once a restore has been tested.

### 17.9 Build order

| Phase | Build | Move on when |
|---|---|---|
| **0. Trust fixes** (Route Mapper) | See 17.10 | The listed tests pass |
| **1. Spreadsheet and engine** | One-trip workbook, `packages/cost`, `packages/hours`, shared test cases | Workbook and engine agree to the cent, and 5 hauliers have priced real jobs with it |
| **2. Haulier app, no server** | Vehicle setup, quote screen with two prices, trip feedback, offline use, export, self-service payment; English only | 3 hauliers use it for at least 5 real quotes each in a week, 10 companies buy Small without our help, and 2 firms with 6–15 trucks commit to the Company plan |
| **3. Hosted version** | Accounts, sync, billing, one paid routing provider, diesel feed | Tolls, hours and distance checked on 20 real lanes, with errors published to users |
| **4. Locate study** | CSV import, comparison, workbook export. Run by us, not self-serve | 2 of 5 qualified offers are paid, and repeat cases take 3 hours or less |
| **5. Scale what sold** | Valhalla, region search, fuel-card import, saved Locate projects | Each item has a paying customer asking for it |

**Phases 0 and 1 can run side by side.** Phase 0 does not block the calculator; it blocks showing the public map to a business customer.

**Stop or rethink** if nobody pays in phase 2, or if hauliers say their current tool is good enough. Then try the €1,500 site comparison with the same engine.

**Not in this plan:** a separate fleet system, ocean and air cost modules, a public API, a chat interface, a worldwide site search, and automatic investment advice. One later option is reading a pasted freight offer into the form with AI. The user would confirm the fields, and AI would never calculate the price.

### 17.10 Phase 0 fixes in Route Mapper

| Fix | Where | Done when |
|---|---|---|
| Arctic route only on request | Add an opt-in flag to `northern_sea_route` in `zones.json`, block it by default in `zones.ts`, add a switch in the app | Shanghai → Warsaw, 20 t, 1 August 2027 avoids the Arctic by default; a December test still passes |
| Warn about Russia and Belarus rail | `restrictions.json` can only close a border today, so add a "needs checking" type and show it on the route card | Rail via Moscow shows the warning; unaffected routes do not |
| Show what the price contains | Split the single `eur` in `RouteLeg` into distance, handling, toll and surcharge | Parts add up to the displayed total, with unit and rate date |
| Correct the OpenSanctions licence | `README.md` and `src/map/attribution.ts` | Both match your actual agreement |
| Decide what stays public | Repository settings and a licence file | You have confirmed that your agreements allow raw data in a public repo |

### 17.11 Tests that must always pass

| Test | Expected |
|---|---|
| €754 full cost, 25% margin | €1,005.34 |
| Return load in 17.4 | €189.24, €339.24 and €1,199.83 |
| Appendix B | €139 and €156 per trip; A ahead by €24,000; break-even rent €696,000; about 10,588 trips; 11.25 minutes |
| Cargo value, €3,000 extra and 27 days saved | €225,309 at 18%; €405,556 at 10% |
| 8-hour window, one 45-minute break | 7.25 h of driving |
| Unknown toll | Result marked incomplete, not €0 |
| Lease and depreciation together | Rejected |
| Toll already in the carrier rate | Not added twice |
| Missing lane for one site | No winner declared |
| Unverified loading gate | Site listed as unverified |

### 17.12 Where each agreed point went

| Agreed earlier | Covered in |
|---|---|
| One cost engine, two products | 17.1, 17.3, 17.7 |
| Two prices, not one | 17.4 |
| Source, date and confidence on every number | 17.4 |
| Learning from real trips as the advantage | 17.6 |
| Ranges and ties instead of a forced winner | 17.7 |
| No real-road claims from the current graph | 17.2, 17.5 |
| Private customer data, opt-in sharing | 17.6, 17.8 |
| Validate before infrastructure | 17.9 |
| Trust fixes before demos | 17.10 |

### 17.13 Decisions made on 25 December 2026

| Topic | Decision | What it changes |
|---|---|---|
| **Markets** | Slovakia, then Czechia, then Poland | Three currencies (EUR, CZK, PLN) and three national toll systems. The interface is English only. |
| **Focus** | No A.S.T.R.A. product pauses; PHORA is developed independently | PHORA has its own repository, backlog and releases, and does not depend on the other products. |
| **Price** | Three plans, by number of vehicles | See below |

| Plan | Vehicles | Price | Suggested content |
|---|---|---|---|
| **Small** | 1–5 | **€49 per company per year** | Offline app: two prices, trip feedback, export. The user types km and tolls. |
| **Company** | 6–15 | **€49 per company per month** | Everything in Small, plus accounts, sync, several users, and automatic routes and tolls |
| **Custom** | 16 or more | By agreement | Imports, integrations, support terms |

The prices are decided. The split of features is a proposal, for these reasons:

- **Small must run without our help.** €49 a year is about €4.08 a month. At the €60/hour used earlier, one hour of support costs more than a full year's income. It needs self-service sign-up, a short guide and online payment.
- **Small cannot include paid routing.** Each automatic route costs money, and this price leaves almost no room for it.
- **The step from 5 to 6 vehicles is steep:** €49 to €588 a year, 12 times more. Some companies will report only 5 trucks. The Company plan therefore needs features a bigger firm really wants, not just a higher limit.
- **The Company plan carries the business.** 100 Small customers bring €4,900 a year; 100 Company customers bring €58,800. Small is mainly for reach, feedback and trust.

**Test in the first interviews:** ask firms with 6–15 trucks whether €49 a month is fair and which feature would justify it. Interview at least five of them, not only owner-drivers.

**Decided later the same day:** build in Route Mapper now, move to a private repository later (see 17.0).

**First task:** the one-trip spreadsheet and `packages/cost`, built together and checked against 17.11. That gives you something to put in front of a haulier before any app exists.

**Still to verify:** current storage terms and prices for routing APIs, toll accuracy on real lanes, driving-time limits against the legal text, and whether hauliers will enter actual trip data. The last one matters most, because the learning feature depends on it.
