import { describe, expect, it } from "vitest";
import { mergeNavigation, parseCanada, parseNorway, parseS124, parseSpain, parseUkho } from "./navareas.mjs";
import { emscZones, mergeQuakes } from "../lib/earthquakes.mjs";
import { refreshSource } from "../lib/refreshSource.mjs";

const now = Date.parse("2026-12-30T16:00:00Z");
const issue = "2026-12-29T10:00:00Z";

describe("regional maritime warnings", () => {
  it("reads only UKHO detail records and does not turn an aid outage into a closure", () => {
    const row = (ref, body) => `<div class="warning-detail"><section><h2 class="warning-reference">${ref}</h2>
      <h3 class="warning-date-time">291000 UTC Dec 26</h3><pre class="warning-description">${body}</pre></section></div>`;
    const list = `Warnings in force at: 301000 UTC Dec 26${row("WZ 123/26", "Unlit buoy 52-30N 002-00E")}
      ${row("NAVAREA I 120/26", "Dangerous wreck&#xA;52-30N 002-00W")}`;
    expect(parseUkho(list, now)).toMatchObject({ received: 2, zones: [{ center: [-2, 52.5], modes: ["sea"] }] });
    expect(() => parseUkho(list, now + 10 * 86400000)).toThrow(/Stale/);
    expect(() => parseUkho("<html>maintenance</html>", now)).toThrow();
  });

  it("parses Spanish decimal commas, preserves regional reports and refuses stale lists", () => {
    const xml = `<relacion fecha="29/12/2026">
      <navarea id_nav="0041" fecha_emi="2026-12-27" asunto="ESTUDIO SÍSMICO"><![CDATA[36-51,60N 020-48,00E]]></navarea>
      <navarea id_nav="0042" fecha_emi="2026-12-27" asunto="POSIBLES MINAS A LA DERIVA" loca="MAR NEGRO">No point</navarea>
      </relacion>`;
    const list = parseSpain(xml, now);
    expect(list.zones[0].center).toEqual([20.8, 36.86]);
    expect(list.advisories).toMatchObject([{ area: "black_sea" }]);
    expect(() => parseSpain(xml.replace("29/12", "30/01"), now)).toThrow(/Stale/);
  });

  it("requires complete in-force summaries for both Canadian areas and a current Norwegian issue", () => {
    const message = (n, body) => `<table class="navarea-text-style">NAVAREA ${n} ${body}</table>`;
    const page = `from 3 total results ${message("XVII 1/2026", "WARNINGS IN FORCE AT 251100 UTC Dec 26")}
      ${message("XVIII 2/2026", "WARNINGS IN FORCE AT 251100 UTC Dec 26")}${message("XVIII 3/2026", "SHOAL 70-30N 080-05W")}`;
    expect(parseCanada([page], now).zones).toHaveLength(1);
    expect(() => parseCanada([page.replace("from 3", "from 6")], now)).toThrow(/Incomplete/);
    expect(parseNorway("Number: 12/26 Date: 281830 UTC dec 26 Warning: NAVAREA XIX 12/26 RIGLIST", now).zones).toEqual([]);
  });

  it("honours S-124 axis order and cancellation, without double charging retransmissions", () => {
    const gml = `<S124:Dataset><S124:members><S124:NavwarnPreamble><S124:messageSeriesIdentifier>
      <S124:nameOfSeries>NAVAREA II</S124:nameOfSeries><S124:year>2026</S124:year><S124:warningNumber>44</S124:warningNumber>
      </S124:messageSeriesIdentifier><S124:publicationTime>${issue}</S124:publicationTime>
      <S124:cancellationDate>2026-12-31T01:00:00Z</S124:cancellationDate></S124:NavwarnPreamble>
      <S124:NavwarnPart><S124:warningInformation><S124:navwarnTypeDetails code="73">Dangerous Wreck</S124:navwarnTypeDetails>
      </S124:warningInformation><S100:Point srsName="http://www.opengis.net/def/crs/EPSG/0/4326"><gml:pos>42 -12</gml:pos>
      </S100:Point></S124:NavwarnPart></S124:members></S124:Dataset>`;
    const zone = parseS124(gml, "shom", now);
    expect(zone.center).toEqual([-12, 42]);
    expect(parseS124(gml, "shom", now + 86400000)).toBeNull();
    expect(() => parseS124(gml.replace("4326", "3857"), "shom", now)).toThrow(/CRS/);
    expect(mergeNavigation([{ ...zone, id: "navwarn_ii_2026_0044" }, zone], now)).toEqual([zone]);
  });

  it("does not revive a previous copy of a refreshed record during a partial delivery", async () => {
    const zone = { id: "shom_2026_2", hazardKind: "navwarning", detectedAt: issue };
    const result = await refreshSource({
      id: "shom", label: "SHOM", prefix: "shom_", previousZones: [zone, { ...zone, id: "shom_2026_3" }],
      previousStatus: { lastSuccessAt: new Date(now - 3600000).toISOString() }, now: new Date(now).toISOString(),
      fetchZones: async () => ({ zones: [zone], received: 1, failures: [{ prefix: "shom_", error: "partial" }] }),
    });
    expect(result.status).toMatchObject({ status: "partial", received: 1, mapped: 1, retainedZones: 1 });
    expect(result.zones.map((z) => z.id)).toEqual(["shom_2026_2", "shom_2026_3"]);
  });
});

it("uses EMSC for independent events but merges close origins reported by both agencies", () => {
  const [quake] = emscZones({ features: [{ id: "123", properties: { mag: 6, time: issue }, geometry: { coordinates: [2, 45] } }] });
  const usgs = { ...quake, id: "quake_abc", center: [2.02, 45.01] };
  expect(mergeQuakes([quake, usgs], now)).toEqual([usgs]);
  expect(mergeQuakes([quake, { ...usgs, detectedAt: "2026-12-29T10:05:00Z" }], now)).toHaveLength(2);
});
