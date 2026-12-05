import { feature } from 'topojson-client';
import { geoContains, geoBounds } from 'd3-geo';

export function countriesFrom(topo) {
  return feature(topo, topo.objects.countries).features.map(f => ({ ...f, bbox: geoBounds(f) }));
}

function inBox(b, lat, lon) {
  const [[w, s], [e, n]] = b;
  if (lat < s - 0.5 || lat > n + 0.5) return false;
  return w <= e ? lon >= w - 0.5 && lon <= e + 0.5 : lon >= w - 0.5 || lon <= e + 0.5;
}

export function countryAt(list, lat, lon) {
  for (const c of list) {
    if (c.bbox && !inBox(c.bbox, lat, lon) && c.properties.name !== 'Antarctica') continue;
    if (geoContains(c, [lon, lat])) return c;
  }
  return null;
}

export function flowsInCountry(country, flows) {
  if (!country) return [];
  return flows.filter(f => f.kind === 'public' && f.lat != null && f.lon != null && geoContains(country, [f.lon, f.lat]));
}

export async function loadCountries(url) {
  return countriesFrom(await (await fetch(url)).json());
}
