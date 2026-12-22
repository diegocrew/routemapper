/**
 * Credit for the data this app ships, shown in the map's attribution control
 * alongside the basemap's own.
 *
 * Not merely courtesy: OpenSanctions and UCDP are CC-BY, so attribution is the
 * licence condition under which their data is here at all. The rest are public
 * bodies whose terms ask to be named. Anything added to the fetch tools in
 * tools/feeds/ belongs in this string too — the README's data-sources table is
 * the fuller version of the same list.
 */
const source = (name: string, href: string) => `<a href="${href}" target="_blank" rel="noreferrer">${name}</a>`;

export const DATA_ATTRIBUTION = [
  `Network: ${source("Natural Earth", "https://www.naturalearthdata.com/")}`,
  source("searoute", "https://github.com/genthalili/searoute-py"),
  source("Wikidata", "https://www.wikidata.org/"),
  `| Cyber reports: ${source("GDELT", "https://www.gdeltproject.org/")}, cities from ${source("GeoNames", "https://www.geonames.org/")} (CC BY)`,
  `| Hazards: ${source("USGS", "https://earthquake.usgs.gov/")}`,
  source("GDACS", "https://www.gdacs.org/"),
  source("NOAA NHC", "https://www.nhc.noaa.gov/"),
  source("JTWC", "https://www.metoc.navy.mil/jtwc/jtwc.html"),
  source("US tsunami warning centres", "https://www.tsunami.gov/"),
  source("NGA", "https://msi.nga.mil/"),
  source("NASA FIRMS", "https://firms.modaps.eosdis.nasa.gov/"),
  source("NOAA AWC", "https://aviationweather.gov/"),
  source("NOAA NWS", "https://www.weather.gov/"),
  source("WMO SWIC", "https://severeweather.wmo.int/"),
  `${source("UKMTO", "https://www.ukmto.org/")} (OGL v3.0) via ${source("Hormuz Ship Monitor", "https://hormuz.data-tracking.net/")}`,
  source("GPSJam", "https://gpsjam.org/"),
  source("EASA CZIB", "https://www.easa.europa.eu/en/domains/air-operations/czibs"),
  source("UCDP", "https://ucdp.uu.se/"),
  `| Risk: ${source("OpenSanctions", "https://www.opensanctions.org/")}`,
  source("GDELT", "https://www.gdeltproject.org/"),
  source("US State Department", "https://travel.state.gov/"),
  source("Global Affairs Canada", "https://travel.gc.ca/travelling/advisories"),
  `| Conditions: ${source("IMF PortWatch", "https://portwatch.imf.org/")}`,
  source("PEGELONLINE", "https://pegelonline.wsv.de/"),
  source("NSIDC MASIE", "https://nsidc.org/data/g02186"),
  source("Panama Canal Authority", "https://pancanal.com/"),
  `| Market: ${source("Shanghai Shipping Exchange", "https://en.sse.net.cn/")}`,
  source("US EIA", "https://www.eia.gov/"),
  source("ECB", "https://www.ecb.europa.eu/"),
  `| Cables: ${source("TeleGeography", "https://www.submarinecablemap.com/")}`,
  `| Borders: ${source("US CBP", "https://bwt.cbp.gov/")}`,
].join(", ").replace(/, \|/g, " |");
