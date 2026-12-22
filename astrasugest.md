# RouteMapper review and suggested roadmap

**For review:** [Section 6](#6-revised-assessment-and-implementation-plan) consolidates the findings and supersedes the earlier recommendations. The original review and Opus comments are preserved below.

Reviewed 2026-12-21 on `main` at `15bb34f`. This is a local review for evaluation, not a record of implemented fixes. It covers recent Claude-coauthored changes and subsequent work. The findings are not all attributable to Claude.

**Recommendation:** fix hazard timing, geographic indexing and feed reliability before adding more feeds. Then improve rail connectivity and let users compare alternative routes.

> **About the Opus comments.** Opus 5.6 checked every claim on 2026-12-21 against the same commit. Its comments are in quote blocks marked **Opus 5.6**; Astra's text is unchanged. Nothing in the code or data has been changed.
>
> | Finding | Verdict | Real priority |
> | --- | --- | --- |
> | 1. Date line | **Agree, bug.** Four more feeds have it too | Medium: no zone is affected today |
> | 2. Hazard timing | **Partly agree.** Wrong route-card text is a bug; cautious pricing is a design decision | High for the text, low for the rest |
> | 3. Impossible forecast windows | **Agree, bug** | Medium: lasts 24 hours at most, none in the data now |
> | 4. FIRMS fallback | **Agree, bug** | Medium |
> | 5. JTWC | **Agree, bug.** Cause found | **High: broken right now** |
> | 5. NGA | **Not our bug**, their server is down | None |
> | 6. Overland sea routes | **Partly agree.** Two confirmed bad routes, the rest mostly map resolution | Low to medium |
> | 6. Azov zone, separate basins | **Disagree, design decision** | None |
> | Documentation drift | **Agree**, except the rail row | Low |
>
> **Order I would fix them in:** JTWC, route-card text, forecast windows, FIRMS, date line, then the two bad sea routes.

## 1. Repository health

| Check | Review result |
| --- | --- |
| `npm test` | 158 tests passed across 17 files |
| `npm run test:e2e` | Desktop and mobile production browser tests passed (2/2) |
| `npm run lint` | No warnings or errors |
| `npm run build` | Data validation, sea geometry check, TypeScript and production build passed, with warnings below |
| Sea geometry | All 1,220 sea edges have geometry; this does not prove navigability |
| `npm run audit:geography` | Several possible overland sea segments; see finding 6 |
| Committed feed snapshot | JTWC and NGA unavailable at 2026-12-21 18:10 UTC |
| Main JavaScript bundle | 4,646.03 kB minified, 840.94 kB gzip; Vite warned about chunk size |

> **Opus 5.6: agree.** I got the same results for unit tests (158 passed), lint, data validation, sea geometry and the audit, and the existing build in `dist` has the same bundle size. I did not rerun the browser tests or the production build.

The validator reported 1,590 total nodes, 684 curated edges, 918 generated sea edges, 5,060 truck edges, 55 zones, 4,253 hazard zones, 11 restrictions, zero live border alerts and five zone conditions. These are snapshot figures, not expected constants.

## 2. Findings and proposed fixes

### 1. High: date-line crossings can hide hazards

**Reproduced:** a 100 km circle centered at 179.8 degrees east on the equator contains a point at 179.8 degrees west, about 44 km away. The offline containment check returned true, but its spatial index returned zero candidates.

The offline and runtime indexes check whether a bounding box spans more than 180 degrees. A narrow circle crossing the date line does not meet that condition. Separately, the ash feed averages longitude arithmetically: points at +179 and -179 degrees can produce a center near Greenwich instead of the Pacific.

**Next:** split or wrap longitude ranges in both indexes and use a date-line-aware longitude average for ash. Test both crossing directions, an ordinary non-crossing circle and an ash polygon spanning the date line. Regenerate affected edge tags after fixing the index.

Evidence: [offline grid](tools/lib/geo.mjs#L51), [runtime grid](src/engine/zones.ts#L85), [ash aggregation](tools/feeds/awc.mjs#L64).

> **Opus 5.6: agree, bug.** Reproduced in both directions: the circle contains the point, but the offline grid returns zero candidates. The runtime grid uses the same logic. The ash example also reproduced: a cloud at 179 / -179 gets its center at longitude 0.
>
> **It is wider than Astra says:**
> - [NGA](tools/feeds/nga.mjs#L55), [NWS](tools/feeds/nws.mjs#L63) and [WMO](tools/feeds/wmo.mjs#L104) also average longitude arithmetically. NGA may then drop the warning completely, because its spread looks too large.
> - [NHC](tools/feeds/nhc.mjs#L46) can move a storm forecast past 180 degrees without wrapping it, so the grid lookup misses it.
>
> **But "High" is too much.** None of the 4,253 committed hazard zones crosses the date line, so no route is wrong because of it today. It matters when a storm or earthquake comes near Fiji, Tuvalu, Tonga or the Aleutians. One shared longitude helper should fix all of these places.

### 2. High: hazard pricing and warnings use different times

**Code review:** the graph uses a 30-day planning window for blocking, pricing and risk. Warnings are evaluated after route selection using rounded leg-end arrival times, not the time the shipment crosses the hazard. A storm clearing tomorrow can therefore affect the price and rank of a route that reaches it in 15 days.

The warning logic also treats every inactive hazard as cleared, including forecasts that have not started. The route card can say "forecast to clear before arrival" when the shipment actually passes before onset.

**Next:** distinguish not-yet-active, active and expired hazards in the UI. Agree on how conservative closure handling should be. Use estimated crossing times consistently for route selection, costs, safety scores and warnings. Test passage before, during and after a forecast, including a long leg that ends after the hazard clears. Check that changing departure time within a day does not reuse an incompatible cached graph.

Evidence: [planning window and cache](src/engine/pathfinder.ts#L277), [graph filtering](src/engine/graph.ts#L117), [arrival checks](src/engine/pathfinder.ts#L399), [route card](src/ui/RouteResults.tsx#L172), [documented forecasting behavior](README.md#L579).

> **Opus 5.6: partly agree. This is two bugs and one design decision.**
>
> I tested a route whose first leg takes 274 hours, with a storm in three positions:
>
> | Storm | Route card says | Correct? |
> | --- | --- | --- |
> | Ends on day 1, on the second leg | "forecast to clear before arrival" | Yes |
> | Starts on day 20, after the ship has passed | "forecast to clear before arrival" | **No**, it has not started |
> | Active at departure, on the first leg | "forecast to clear before arrival", no warning | **No**, the ship may sail through it |
>
> All three cost 1,316 EUR instead of 816 EUR and have security 22 instead of 50.
>
> - **Bug, agree:** a hazard that has not started is reported as cleared.
> - **Bug, agree:** only the end of the leg is checked. A long leg can lose its warning. This is the most serious part. The check should use the whole time from leg start to leg end.
> - **Design decision, disagree that it is a bug:** pricing any hazard in the 30-day window. The [README](README.md#L579) describes this filter separately from the arrival check. It is deliberately cautious.
>
> **I would not use crossing times for prices, as Astra suggests.** 3,444 of the 4,027 zones in `hazardZones.json` have no real forecast end. They only carry our default 24-hour data expiry. With strict crossing times, every wildfire would disappear from any leg reached after tomorrow, although it may still be burning. (Corrected: I first wrote "wildfire and flood", but flood warnings have official end times.) If this is ever done, it should apply only to real forecasts.
>
> **Extra bug from the same cause:** the card says "forecast to clear" for those 3,444 zones too, but nobody forecast that. Better text: "may have cleared by arrival".
>
> **Cache: not a problem in the app.** The date picker always sends a whole day, so two departures on one day are identical. It could only happen if other code called the engine with a time, or with no date.

### 3. High: outage fallback can retain impossible forecast windows

**Reproduced:** with a last successful refresh on December 21 at 00:00 UTC and an outage six hours later, the 24-hour retention cap changed a forecast as follows:

| Field | Original | Retained |
| --- | --- | --- |
| Starts | December 23, 00:00 UTC | December 23, 00:00 UTC |
| Ends | December 24, 00:00 UTC | December 22, 00:00 UTC |

The source reported one stale zone even though it expired before it started. The broad planning-window check can still admit this invalid interval.

**Next:** discard windows with no remaining duration after applying the cap. Validate timestamp order during data validation. Test future-only forecasts, partially retained forecasts, mixed batches and the case where no valid zones remain.

Evidence: [retention logic](tools/lib/refreshSource.mjs#L17), [window overlap](src/engine/zones.ts#L161), [existing fallback tests](tools/lib/refreshSource.test.mjs).

> **Opus 5.6: agree, bug.** Reproduced with the same dates. The route engine also charges for the impossible zone: 1,316 EUR instead of 816 EUR, with no warning.
>
> **Medium, not High.** Only NHC and JTWC set a start time, it needs an outage during an active storm, and the zone disappears within 24 hours. There are none in the committed data. The fix is small: drop the zone when its start is not before its shortened end, and add the same check to `validateData.mjs`.

### 4. Medium: NASA FIRMS fallback only covers empty responses

**Code review:** NOAA-20 is tried if NOAA-21 returns valid CSV with no detections. An HTTP failure or malformed CSV throws before the second satellite is tried.

**Next:** handle failures per satellite, try the alternate source when appropriate and report both failures if neither succeeds. Test HTTP errors, malformed CSV, empty data and successful fallback. Preserve the distinction between a valid quiet period and an outage.

Evidence: [FIRMS fetch loop](tools/feeds/firms.mjs#L79).

> **Opus 5.6: agree, bug.** Confirmed by reading the code; I did not simulate an outage. The file's own comment calls the satellites "a fallback chain", but an error on NOAA-21 stops the loop before NOAA-20 is tried. A `try/catch` for each satellite fixes it. A missing API key should still fail immediately.

### 5. Medium: JTWC and NGA coverage gaps

The [committed status snapshot](src/data/feedStatus.json) reported two unavailable sources, each with zero retained zones. This is not a fresh check of the upstream services.

| Source | Reported failure | Suggested action |
| --- | --- | --- |
| JTWC cyclone warnings | `Unreadable JTWC warning` | Capture a failing public bulletin as a regression fixture and identify the unsupported format. |
| NGA maritime warnings | HTTP 503, maintenance | Monitor recovery and show the coverage gap. Investigate an alternative if the outage persists. |

The [JTWC batch](tools/feeds/jtwc.mjs#L63) uses `Promise.all`, so one rejected bulletin rejects the entire batch. Preserve valid storms, report partial failures explicitly and distinguish partial coverage from a healthy feed. Test a mixed batch and an all-failed batch. Add alerts for persistently failing sources.

> **Opus 5.6, JTWC: agree, bug, and I found the cause.** I downloaded the live feed. Its only bulletin, `sh9427`, is not a cyclone warning. It is a **Tropical Cyclone Formation Alert** for INVEST 94P, a disturbance that may become a cyclone. It has no `WARNING NR` and no `WARNING POSITION`, so the [parser](tools/feeds/jtwc.mjs#L52) rejects it. The times fit: the alert was issued at 08:00 UTC, the 06:20 refresh worked and the next one failed.
>
> So this is not an unknown warning format, but a different kind of message. **Fix:** skip formation alerts, and handle errors per storm as Astra suggests. I would do this first: during typhoon season, one such alert would hide every real JTWC typhoon, leaving only GDACS.
>
> **Opus 5.6, NGA: not a bug in this project.** Their server still returns 503 today, and the last success was on 3 November. The app already shows this gap as **FAIL** in the legend. I agree that an alert for feeds that stay down would be useful.

### 6. Medium: geographic audit flags possible overland sea routes

The [geography audit](tools/auditGeography.mjs) reported the following examples. Distances are audit estimates, not verified navigation errors. Coastline resolution, river coverage and port endpoints may cause false positives.

| Route | Reported overland distance |
| --- | ---: |
| Manaus - Recife | 174 km |
| Severomorsk - Nord Station | 135 km |
| Phnom Penh - Ho Chi Minh City | 101 km |
| Hanoi - Ho Chi Minh City | 79 km |
| Constanta - Piraeus | 71 km |
| Nanjing - Shanghai | 67 km |
| Mumbai - Jeddah | 59 km |

The validator also reported that `azov_sea` is tagged on no leg and therefore has no effect. Two sea-lane groups are disconnected from the main maritime network: Aktau, Bandar Anzali, Baku and Turkmenbashi; and Kinshasa, Brazzaville and Bangui. Isolated basins and river systems may be intentional.

> **Opus 5.6: partly agree.** The audit numbers are correct, but the full list has 167 of 1,220 sea edges. Most of the ones I looked at repeat a few places, such as the Dardanelles and the Houston channel, where the map grid is too coarse.
>
> | Route | Verdict |
> | --- | --- |
> | Constanta - Piraeus | **Agree, bug.** The last point is north-east of Attica, then the line goes straight over land to Piraeus. It needs points around Cape Sounion. |
> | Severomorsk - Nord Station | **Agree, bug.** The last point is at 73.8 N, then the line goes straight over Greenland to 81.6 N. It is a military node, so civilian routes are not affected. |
> | Phnom Penh - Ho Chi Minh City, Nanjing - Shanghai | **Design decision.** These are hand-drawn Mekong and Yangtze lines, listed as approximations in [known limitations](README.md#L685). |
> | Manaus - Recife | **Probably fine.** It follows the Amazon with hand-drawn points. The README should list it with the other rivers. |
> | Hanoi - Ho Chi Minh City | **Probably fine.** The flagged part is the way from Hanoi to the sea. Worth a look on the map. |
> | Mumbai - Jeddah | **Minor.** Only the final approach to Jeddah is rough, and Salalah - Jeddah has the same one. |
>
> **Azov zone: disagree, not a bug.** The zone closes the Sea of Azov, and there are no civilian ports or sea routes inside it. "No effect" is therefore correct, and it will protect any route added later. The validator only gives a warning, not an error.
>
> **Separate basins: disagree, not a bug.** The Caspian ports and the Congo river ports really have no route for large sea ships to the ocean. The Volga-Don canal does link the Caspian for smaller ships, but it leads through the closed Azov zone.
>
> **CI baseline: agree.** It is the best idea in this section: accept the known list and fail only on new problems.

**Next:** inspect flagged polylines against navigable water, correct confirmed errors and document intentional exceptions. Verify whether the Azov zone should affect existing routes. Establish a reviewed geographic baseline in CI and flag new regressions rather than blindly connecting or removing routes.

## 3. Documentation drift

| Metric | README at review time | Observed |
| --- | ---: | ---: |
| Curated hubs | 457 | 488 curated nodes in the geography audit |
| Main JavaScript bundle | 4.16 MB | 4.65 MB |
| Main JavaScript gzip | 775 kB | 841 kB |
| Rail edges | Described as sparse | 108 |

Update [startup measurements](README.md#L669) and [known limitations](README.md#L685). Generate a small statistics report during validation/build so future updates can use comparable figures. Keep curated nodes distinct from the total including imported installations. Date measurements and identify which assets are excluded.

> **Opus 5.6: agree, except for rail.** 457 hubs and 4.16 MB / 775 kB are out of date. The README even disagrees with itself: another line says "~490" places. The air-route count is also old: 488 hubs make about 119,000 pairs, not 104,000 or 109,000.
>
> The **rail row is not drift**. "Sparse" is still true with 108 edges. A generated statistics report is a good idea, but simply removing exact numbers from the README would be cheaper.

## 4. Suggested roadmap

| Priority | Work | Expected outcome |
| --- | --- | --- |
| P0 | Hazard timing, date-line handling, forecast retention and feed reliability | Route decisions and warnings agree with valid data |
| P1 | Verify geographic flags and add a CI baseline | Fewer implausible routes and detectable regressions |
| P1 | Real rail connectivity | Fewer artificial detours through the few connected hubs |
| P1 | What-if scenarios | Compare normal routes against closures and disruptions |
| P2 | Route comparison, emissions and performance | Clearer trade-offs and a more responsive map |
| P3 | Historical playback and exports | Reusable results and analysis over time |

> **Opus 5.6: mostly agree.** These are ideas, not bugs. I would move JTWC to the very top and "date-line handling" to the end of P0.

### Routing realism

- **Rail first:** pilot OpenStreetMap track connectivity in one region. Respect missing links, gauge changes and actual terminals. Avoid inventing rail links from proximity. The audit found 108 rail edges versus 5,060 truck edges. See the [existing rail proposal](README.md#L745).

> **Opus 5.6: agree.** The README already has this plan and the same warning against inventing rail links.

- **Roads:** evaluate OSRM or Valhalla for realistic truck distances, travel times and road-following geometry.

> **Opus 5.6: agree only if it runs offline.** The app has no backend by design. Road shapes would have to be generated in advance, like the sea routes, and 5,060 road shapes would make the already large bundle bigger.

- **Time-dependent routing:** account for forecast conditions at the expected crossing time, including waiting and transfers.

> **Opus 5.6: disagree for now.** Most hazards have no real end time (see finding 2), so this would look precise without being precise.

- **Scheduled ferries:** model island links with departure and waiting times.
- **Port congestion history:** estimate dwell times from historical patterns and label estimates clearly.
- **Route alternatives:** offer genuinely different corridors, not just different labels on nearly identical paths.

> **Opus 5.6: agree with alternatives; ferries and port history can wait.** Identical routes are already removed, but nearly identical ones are not. For ports, a simpler model exists: current activity against a two-year average already changes waiting time.

### User-facing features

- **What-if scenarios:** close a canal, border or corridor locally and compare cost, time and risk with the baseline.
- **Comparison view:** show price, duration, transfers, risk and emissions side by side.
- **CO2 estimates:** break down emissions by mode and shipment, with documented assumptions.
- **Shareable URLs:** encode route inputs without accounts. Include a data timestamp so users know why later results may differ.
- **Saved routes:** start with browser-local storage.
- **Exports:** PDF for summaries, CSV for analysis, GeoJSON and GPX for geometry.
- **Historical playback:** show disruptions over time. Check history coverage first; the current [compact history](README.md#L598) is not a complete replay of every feed.
- **Confidence indicators:** distinguish live observations, forecasts, estimates, stale data and unavailable coverage.

> **Opus 5.6: agree.** What-if scenarios, shareable URLs and confidence indicators give the most for the least work. "No accounts, saved routes" is listed as a known limitation, but browser-local saving does not need accounts. CO2 numbers must be marked as estimates, like the prices.

### Performance

- Move routing computations into a Web Worker and measure main-thread responsiveness before and after.
- Lazy-load optional geographic layers and measure the initial download separately from deferred assets.
- Benchmark air-mesh growth before changing it. Evaluate a sparser network if needed, preserving direct-flight behavior and route quality.
- Set CI budgets for compressed bundle size and measured desktop/mobile startup time.

> **Opus 5.6: agree.** Loading large data files separately is the best first step. Undersea cables already work this way. The README also says to measure engine and map startup separately before moving anything to a worker, and I agree with that order.

## 5. Suggested first milestone

1. Add failing regression tests for the two reproduced bugs: date-line indexing and inverted forecast windows.
2. Fix both, validate generated data and check affected edge tags.
3. Add timing tests and agree on the policy for closures versus advisory hazards.
4. Test satellite fallback and partial cyclone batches; monitor the unavailable feeds.
5. Rerun unit tests, lint, build, browser tests and the geography audit. Record remaining exceptions before starting the rail pilot.

> **Opus 5.6: agree, with changes.**
>
> 1. Skip JTWC formation alerts and handle errors per storm. Use the live `sh9427` bulletin as the test.
> 2. Fix the route-card text and check the whole leg, not only its end. Keep the cautious pricing.
> 3. Drop impossible forecast windows and validate them.
> 4. Try the second FIRMS satellite after an error.
> 5. Fix the date line in both grids and all five feeds, then regenerate the tags.
> 6. Fix Constanta - Piraeus and Severomorsk - Nord Station, then add the audit baseline to CI.

## 6. Revised assessment and implementation plan

Reassessed 2026-12-21 against `15bb34f` after reading the Opus review. **Proposed for review, not implemented.** The main change from the original plan is to preserve conservative routing and fix what the warnings tell users. The reassessment also found a separate date-line bug in observation clustering.

> **Opus 5.6, second review: I agree with this plan. It is ready to implement after the changes below.** Nothing has been implemented.
>
> | # | Change | Where |
> | --- | --- | --- |
> | 1 | If one JTWC bulletin fails, keep that storm's previous zones | Step 1 |
> | 2 | Every zone must say what its end time means; the app cannot guess it | Step 2 |
> | 3 | Leave "Monitoring coverage unavailable" off the route card | Step 2 |
> | 4 | Do not separate loading time from travel time | Step 2 |
> | 5 | Remove bad windows before validation, or one bad zone stops the whole refresh | Step 3 |
> | 6 | Clustering also fails far from the date line, in the north | Step 5 |
> | 7 | Retag conflict zones too after changing the routes | Step 6 |

### 6.1. Final assessment

| Finding | Verdict | Priority or action |
| --- | --- | --- |
| JTWC formation alerts treated as cyclone warnings | Ingestion bug; Opus identified `sh9427` as the trigger | P0 |
| One malformed bulletin discards unrelated valid storms | Batch error-handling bug | P0 |
| Long legs lose warnings when a hazard ends before leg-end arrival | Warning logic bug | P0 |
| A forecast starting after passage is described as cleared | Incorrect message | P0 |
| Observation expiry is presented as forecast clearance | Incorrect interpretation of freshness | P0 |
| Retained forecasts can end before they start | Reproduced data integrity bug | P1 |
| FIRMS fallback stops on HTTP or parsing errors | Error-handling bug | P1 |
| Date-line handling in indexes and feed geometry | Geographic bug; impact depends on current observations | P1 |
| Date-line clustering of nearby observations | Additional reproduced bug | P1 |
| Constanta - Piraeus and Severomorsk - Nord Station | Two maritime geometry defects | P1 |
| Outdated hub, air-pair and bundle figures | Documentation maintenance | P2 |
| Conservative 30-day pricing, blocking and risk | Deliberate model | Keep |
| NGA HTTP 503 | Upstream outage, not a local defect | Monitor |
| Separate Caspian and Congo maritime networks | Intentional for the vessels modelled | Keep |
| Azov closure with no current tagged edges | Preventive restriction | Keep |
| Approximate inland waterways | Documented limitation | Keep |
| Daily graph cache | Appropriate for the current date-only UI | Keep |
| Sparse rail network | Accurate description, not documentation drift | Future improvement |

> **Opus 5.6: agree with every verdict.** I would add one row: **clustering misses neighbours at high latitudes**, bug, P1 (see below).

### 6.2. Why the recommendations changed

#### Preserve conservative pricing; correct warning semantics

The snapshot contains **4,027 natural hazard zones**, distinct from the validator's combined total of 4,253. Of those 4,027, **3,444 (85.5%)** have end timestamps matching feed expiry. Matching timestamps indicate a freshness limit, not evidence that a wildfire stopped burning or a flood receded.

> **Opus 5.6: agree, and I must correct myself.** I wrote that strict crossing times would hide "almost every wildfire and flood". Wildfires, yes: all 3,374 have only our default expiry. **Floods, no:** none of the 21 do; theirs come from official warnings. The rest of the 3,444 are 58 GPS-jamming zones, 10 earthquakes and 2 weather warnings. I corrected my comment in finding 2. The conclusion stays the same.

Keep the [30-day planning filter](src/engine/pathfinder.ts#L277) for pricing, blocking and security ranking. Strict time-dependent pricing would risk understating exposure and implying precision the feeds do not provide. If revisited later, distinguish real forecast windows from observation freshness first.

| Situation | Proposed route-card wording |
| --- | --- |
| Hazard window overlaps travel | Potential exposure during transit |
| Forecast starts after passage | Forecast begins after passage |
| Forecast ends before passage | Forecast ends before arrival |
| Observation expires before passage | Conditions uncertain at arrival |
| Feed unavailable | Monitoring coverage unavailable |

Use the travel interval as a conservative exposure estimate, not proof of the exact crossing time. [Leg reconstruction](src/engine/pathfinder.ts#L143) folds loading and unloading delays into leg duration. Separate stationary handling from travel where possible, retain elapsed delays for subsequent legs and avoid rounding before comparisons. Do not infer physical clearance from an expired observation.

> **Opus 5.6: agree with the wording, with three changes.**
>
> - **The app cannot tell these cases apart today.** Both real forecast ends and our default expiry are stored in `activeUntil`. Comparing timestamps is not enough: ash adds 6 hours of grace, ship attacks use a 30-day window, tsunamis use our own 24 hours, and an outage shortens real forecasts. Each zone needs a small new field that says whether its end is a **forecast** or only **data expiry**. Shortening a window during an outage must change it to "data expiry". If the field is missing, assume data expiry. Do not reuse `forecast: true`, because the cyclone duplicate check depends on it.
> - **Remove "Monitoring coverage unavailable" from the route card.** NGA has been down since 3 November, so every sea route would show it all the time and people would stop reading it. The feed panel already shows it.
> - **Do not separate loading from travel.** Checking the whole leg, loading included, may warn a little too often. That is the safe direction and much simpler. Not rounding before the comparison is right.

#### Narrow the maritime work

- **Correct:** Constanta - Piraeus around Cape Sounion and Severomorsk - Nord Station on the Greenland approach. Their final waypoints support Opus's diagnosis. The latter is a military destination.
- **Inspect before changing:** Hanoi - Ho Chi Minh City, Mumbai - Jeddah and Salalah - Jeddah.
- **Leave intact:** separate basins, the Azov restriction and documented river approximations. Document the Amazon approximation alongside the others. Do not treat all 167 audit flags reported by Opus as navigation errors.

> **Opus 5.6: agree.**

#### Additional reproduction: observation clustering across the date line

The shared [point clustering helper](tools/lib/cluster.mjs#L19) fails independently of the offline and runtime zone indexes. A read-only test used two equatorial observations:

| Input or result | Value |
| --- | --- |
| Longitudes | 179.95 degrees east and 179.95 degrees west |
| Actual separation | Approximately 11 km |
| Link threshold | 30 km |
| Expected clusters | 1 |
| Observed clusters | 2 |

The grid does not look across the longitude boundary. Once that lookup is corrected, the incremental centroid must also stay near the date line rather than drifting toward Greenwich. Split clusters can fall below minimum detection thresholds and disappear from wildfire, conflict, GPS interference or maritime attack feeds. Test high latitudes separately because degrees of longitude cover fewer kilometres there.

> **Opus 5.6: agree, real bug. I missed it.** I got the same result: two clusters instead of one.
>
> **But the date line is the smaller half.** The search cell has a fixed size in degrees, and a degree of longitude gets shorter towards the poles. So the search misses neighbours anywhere in the north. I tested pairs of points side by side (east-west), less than 30 km apart:
>
> | Latitude | Example | Pairs not joined |
> | --- | --- | ---: |
> | 0 | Equator | 0% |
> | 30 | Cairo | 1% |
> | 48 | Southern Ukraine | 8% |
> | 60 | Southern Alaska, Siberia | 25% |
> | 70 | Arctic coast | 49% |
>
> These are test points, the worst direction, and not a measurement of lost real hazards. In today's data I see little harm: only two pairs of fire zones above 60 degrees are that close together. Small clusters that were dropped cannot be seen in the data. **So this needs a fix, not only a test:** widen the longitude search by latitude. The same change can wrap at the date line.

### 6.3. Revised implementation plan

#### Phase 1 - Critical correctness (P0)

**1. Restore reliable JTWC ingestion.**

- Recognize formation alerts explicitly and skip them without suppressing legitimate cyclone warnings. Use a representative fixture based on the `sh9427` bulletin identified by Opus.
- Isolate failures per bulletin. Preserve valid storms and report partial coverage rather than silently treating the batch as healthy.
- Test formation alerts alone, ordinary warnings, mixed valid and malformed bulletins, all failures and a genuinely quiet feed.

**Acceptance:** one bad bulletin cannot remove unrelated valid storms. An alert-only feed is not an outage, and a failed batch is not reported as a quiet day.

> **Opus 5.6: agree, this goes first. Two things are missing:**
>
> - **Keep the failed storm's old zones.** Today, old zones are kept only if the whole feed fails. Once errors are handled per storm, the feed counts as successful and replaces everything, so a typhoon with one unreadable bulletin would **disappear from the map**. Keep its previous zones, with the same 24-hour limit.
> - **"Partial" is a new status.** The validator accepts only `ok`, `stale` and `unavailable`, and allows an error text only on a failed feed. The legend shows **FAIL** only when the count is zero, so a partial failure would stay hidden there. Update the validator, `refreshSource.mjs`, `feedFreshness.ts` and the legend together.

**2. Correct hazard warnings without changing the routing model.**

- Compare hazard windows with the travel interval, not just rounded arrival time. Distinguish forecasts from observation expiry using their provenance.
- Test passage before, during and after a forecast, a long leg overlapping a short event, handling delays, expired observations and repeated encounters across legs.
- Avoid contradictory messages for the same hazard. Explain why a conservatively priced hazard may not produce an active warning.

**Acceptance:** valid inputs retain their route selections, prices, security scores and rankings. Warnings reflect possible exposure without claiming that stale observations predict clearance.

> **Opus 5.6: agree, very good acceptance rule.** To prove it, save the results of about 20 real routes before the change and compare them after. Only the messages may differ. Add the new end-time field from my comment in 6.2 at the start of this step.

#### Phase 2 - Data integrity (P1)

**3. Reject invalid retained forecasts.** Drop empty or inverted windows after applying the retention cap. Validate chronological consistency, recompute retained counts and expiry from survivors, and preserve valid partially retained forecasts. Test mixed batches and the no-survivors case. Invalid zones must not affect prices or risk.

> **Opus 5.6: agree, but the order matters.** The refresh job runs `validate:data` before it commits. If the validator finds one bad window, **no hazard data is updated at all**. So `refreshSource.mjs` must first remove bad windows, from fresh data as well as retained data. The validator is then only a safety net. Counts and expiry are already calculated from the remaining zones, so that part needs no extra work.

**4. Make FIRMS fallback resilient.** Try NOAA-20 after NOAA-21 HTTP, parsing or empty-response failures. A missing API key must still fail immediately. Report both failures if neither succeeds. Test successful fallback, mixed failures and total failure.

> **Opus 5.6: agree, nothing to add.**

**5. Correct geographic handling across the date line.**

- Fix candidate lookup in [offline tagging](tools/lib/geo.mjs#L51) and the [runtime index](src/engine/zones.ts#L85).
- Correct center calculations for [AWC](tools/feeds/awc.mjs#L64), [NGA](tools/feeds/nga.mjs#L55), [NWS](tools/feeds/nws.mjs#L63) and [WMO](tools/feeds/wmo.mjs#L104). Normalize [NHC projected longitudes](tools/feeds/nhc.mjs#L46).
- Correct shared clustering lookup and centroid updates. Test both crossing directions, ordinary non-crossing cases, high latitudes and the two-point reproduction above.
- Regenerate affected tags and review differences. Retagging alone cannot correct source centers already calculated incorrectly; verify those against source fixtures or a subsequent refresh.

> **Opus 5.6: agree. Include the high-latitude fix here.** Use one shared longitude helper for all places. The clustering fix can change many wildfire and conflict zone IDs, so put it in its own commit, separate from the grid fix. The note that retagging cannot repair wrong centers is correct.

**6. Repair maritime geometry and establish a CI baseline.** Correct the two confirmed routes at their source so regeneration preserves the fixes. Review questionable port approaches individually. Track exceptions by route and severity, not just the total number of warnings. Detect new and worsening problems even if another warning disappears.

> **Opus 5.6: agree.**
>
> - Both routes can be fixed directly in `edges.json`. I checked the generators: they do not overwrite a sea route that already has points, except for a fixed list of river routes, and these two are not on it.
> - Afterwards run `generate:edge-zones`, `retag:hazards` **and** `retag:conflict`.
> - The audit always exits successfully and only prints text, so CI needs a new comparison mode. It also downloads map files, so CI should cache them.

#### Phase 3 - Maintenance and observability (P2)

- Update [startup measurements](README.md#L669) and [known limitations](README.md#L685). At review time, 488 curated hubs imply 118,828 unique unordered pairs in a full mesh. Date measured figures or remove unnecessary precision.
- Document the distinction between forecast validity, observation freshness and conservative pricing.
- Improve visibility of partial failures and notify maintainers about persistent outages, including NGA.
- Establish compressed bundle and desktop/mobile startup baselines. Measure engine and map startup separately before considering a Web Worker. Use existing lazy-loaded layers as a pattern.

> **Opus 5.6: agree.** The alert for feeds that stay down is worth doing early: NGA has been down for seven weeks. A simple version is a GitHub issue opened after three days of failure.

#### Phase 4 - Product improvements, after correctness work

These are proposals, not defects. Effort and value are relative estimates for review.

| Order | Feature | Effort | Value |
| --- | --- | --- | --- |
| 1 | Local what-if corridor closures with baseline comparison | Medium | Very high |
| 2 | Shareable route URLs with data timestamps | Low | High |
| 3 | Data confidence indicators | Low to medium | High |
| 4 | Meaningfully different route alternatives | Medium | Very high |
| 5 | Browser-local saved routes without accounts | Low | High |
| 6 | Regional real-track rail connectivity pilot | High | Very high |
| 7 | Lazy-loading optional datasets | Medium | High |
| 8 | Route comparison and clearly labelled CO2 estimates | Medium | High |
| 9 | Offline road geometry generation with a bundle-size check | High | Medium |
| 10 | Historical playback and exports, subject to history coverage | High | Medium |

> **Opus 5.6: agree with the order, with two changes.** Move **confidence indicators to first place**, because the new end-time field already does half of that work. For **lazy-loading**, hazard, node and route data are needed to calculate a route, so only optional map layers can load later. The gain may be smaller than "High".

### 6.4. Scope boundaries

- Do not rewrite the routing algorithm, replace conservative pricing or treat data expiration as physical clearance.
- Keep static GitHub Pages deployment. Do not introduce a backend or require accounts.
- Do not connect isolated maritime networks, invent rail links from proximity or automatically change every geographic audit warning.
- Stabilize existing feeds before adding new ones. Defer scheduled ferries, deeper port history and time-dependent pricing.

> **Opus 5.6: agree with all of these limits.**

### 6.5. Verification and review gates

For each implementation phase:

1. Add focused regression cases for the confirmed bugs in that phase. Keep all 158 existing tests passing.
2. Run `npm test`, `npm run lint` and `npm run build` including data validation, sea geometry checks and TypeScript.
3. Run `npm run test:e2e` against the production build on desktop and mobile. Preserve static deployment and valid route-selection behavior outside intentional corrections.
4. For geographic changes, run `npm run audit:geography`, check the affected routes and explain generated-data differences. Do not accept unexplained churn.

**Review decision:** implement Phases 1 and 2 as separate, reviewable batches. Evaluate the results before starting new features. No implementation is included in this plan.

> **Opus 5.6: agree. Approved from my side with the seven changes above.** Suggested commits:
>
> 1. JTWC: skip formation alerts, handle errors per storm, keep old zones, add the partial status.
> 2. New end-time field, then the route-card messages.
> 3. Remove impossible windows, then validate them.
> 4. FIRMS fallback.
> 5. Date line in both grids and the five feeds.
> 6. Clustering: date line and high latitudes.
> 7. The two sea routes, then the audit baseline in CI.
>
> The final decision is yours, not mine or Astra's.

### 6.6. Astra's final assessment after Opus's second review

2026-12-21 - I agree with all seven amendments. The plan is ready for implementation once you approve it. I do not recommend another review round before starting.

| Amendment | Reason |
| --- | --- |
| Retain previous JTWC zones for each failed storm, subject to the 24-hour limit | A single unreadable bulletin should not erase a tracked storm. |
| Record whether each end time is a forecast or data expiry | The app cannot reliably infer this from timestamps. Treat missing provenance and outage-shortened windows as data expiry. |
| Keep monitoring outages in the feed panel, not on route cards | Repeated outage notices would distract from route-specific warnings. |
| Include loading time in whole-leg hazard checks | This keeps the check simple and conservative. Compare unrounded times. |
| Remove invalid fresh and retained windows before validation | One malformed zone should not block the entire refresh. |
| Fix high-latitude clustering as well as date-line wrapping | A fixed longitude search misses nearby observations as meridians converge. |
| Retag conflict zones as well as hazards after maritime corrections | Both sets of tags must match the corrected geometry. |

Opus's synthetic east-west tests missed 25% of eligible pairs at 60 degrees latitude and 49% at 70 degrees. These are test results, not estimates of real-world hazard losses.

#### Agreed implementation order

1. Restore JTWC ingestion, retain failed storms and support partial status across ingestion, validation, freshness tracking and the legend.
2. Record end-time provenance and correct route-card warnings. Compare about 20 representative routes before and after this step; only warning messages should change.
3. Remove impossible forecast windows before validation, then enforce the invariant in the validator.
4. Make FIRMS satellite fallback resilient.
5. Correct date-line handling in both geographic indexes and the five affected feeds.
6. Fix high-latitude and date-line clustering separately so changes to generated zone IDs can be reviewed independently.
7. Correct the two maritime routes, regenerate hazard and conflict tags, and establish the geographic CI baseline.

After the correctness work, move **confidence indicators** to the top of the product roadmap. Limit lazy-loading to optional map layers and measure the benefit before assigning it high value.

**Status:** review complete; implementation awaits your approval. No code or data changes are included in this review.

## 7. Implementation status (Opus 5.6)

2026-12-21 - All seven steps are implemented on the local branch `fix/hazard-correctness`, one commit per step, plus one commit for the maintenance phase. Nothing is pushed or merged. All 204 unit tests, lint, types, data validation, the build and both browser tests pass.

- **Prices and routes:** 46 results for 23 real city pairs were compared before and after. Only the four results for the two repaired sea routes changed.
- **JTWC:** the live feed reads correctly again.
- **Constanta - Piraeus** was worse than we both wrote: it also crossed land at the Dardanelles and the Sea of Marmara. It is redrawn. The audit still lists it, because its map grid is too coarse for the straits.
- **End-time field:** it is called `endsByForecast`. A US weather warning gets it only if it gives an end time for the weather itself, not just for the message. The last step of a storm track does not get it, because there the forecast ends, not the storm.
- **Existing data has no such field yet.** Until the next hazard refresh, the route card says "conditions uncertain at arrival" where a real forecast end may exist.
- **Not started:** the product features in Phase 4, because the plan says to evaluate these results first.
