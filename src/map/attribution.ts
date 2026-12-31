/**
 * Credit for the data this app ships, shown in the map's attribution control
 * alongside the basemap's own.
 *
 * Not merely courtesy: UCDP is CC-BY and OpenSanctions CC BY-NC, so attribution
 * is a licence condition for both, and commercial use of OpenSanctions also
 * needs its data licence. The rest are public
 * bodies whose terms ask to be named. Anything added to the fetch tools in
 * tools/feeds/ belongs in this string too — the README's data-sources table is
 * the fuller version of the same list.
 */
const source = (name: string, href: string) => `<a href="${href}" target="_blank" rel="noreferrer">${name}</a>`;

export const DATA_ATTRIBUTION = [
  `Network: ${source("Natural Earth", "https://www.naturalearthdata.com/")}`,
  source("searoute", "https://github.com/genthalili/searoute-py"),
  source("Wikidata", "https://www.wikidata.org/"),
  `| Town search & report locations: ${source("GeoNames", "https://www.geonames.org/")} (CC BY)`,
  `| Cyber reports: ${source("GDELT", "https://www.gdeltproject.org/")}`,
  `| Hazards: ${source("USGS", "https://earthquake.usgs.gov/")}`,
  source("EMSC", "https://www.seismicportal.eu/"),
  source("GDACS", "https://www.gdacs.org/"),
  source("NOAA NHC", "https://www.nhc.noaa.gov/"),
  source("JTWC", "https://www.metoc.navy.mil/jtwc/jtwc.html"),
  source("US tsunami warning centres", "https://www.tsunami.gov/"),
  source("NGA", "https://msi.nga.mil/"),
  source("UKHO", "https://msi.admiralty.co.uk/RadioNavigationalWarnings"),
  source("SHOM PING", "https://portail.ping-info-nautique.fr/"),
  source("IHM Spain", "https://armada.defensa.gob.es/ihm/Aplicaciones/Navareas/Index_Navareas_xml.html"),
  source("Kystverket", "https://kyvreports.kystverket.no/NavcoReport/navareaxixvarsler.aspx"),
  source("Canadian Coast Guard", "https://nis.ccg-gcc.gc.ca/public/rest/messages/en/search-navareas"),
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
  source("European Commission Weekly Oil Bulletin", "https://energy.ec.europa.eu/data-and-analysis/weekly-oil-bulletin_en"),
  `| Cables: ${source("TeleGeography", "https://www.submarinecablemap.com/")}`,
  `| Borders: ${source("US CBP", "https://bwt.cbp.gov/")}`,
  `| Early warnings: ${source("Port of Rotterdam", "https://pin.portofrotterdam.com/")}`,
  source("Dutch Customs", "https://nh.douane.nl/"),
  source("ProRail", "https://www.prorail.nl/nieuws"),
  source("FNV", "https://www.fnv.nl/"),
  source("Network Rail", "https://www.networkrailmediacentre.co.uk/"),
  source("Unifeeder", "https://www.unifeeder.com/"),
  source("Maersk", "https://www.maersk.com/news"),
].join(", ").replace(/, \|/g, " |");
