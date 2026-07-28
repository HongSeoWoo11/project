import { shelterMarker, userMarker } from './marker.js';

const SEOUL_CITY_HALL = [37.5665, 126.9780];

export function createMap(onMapClick) {
  const map = L.map('map', { zoomControl: false, preferCanvas: true, minZoom: 12 }).setView(SEOUL_CITY_HALL, 15);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  addOfflineBaseMap(map);
  addResilientBaseMap(map);
  map.on('click', event => onMapClick(event.latlng));
  return map;
}

async function addOfflineBaseMap(map) {
  try {
    const response = await fetch('./data/seoul-basemap.geojson');
    if (!response.ok) throw new Error('Offline basemap unavailable');
    const geojson = await response.json();
    L.geoJSON(geojson, {
      style: feature => {
        const kind = feature.properties.kind;
        if (kind === 'water') return { color: '#356b83', fillColor: '#285669', fillOpacity: .9, weight: 1 };
        if (kind === 'park') return { color: '#49764e', fillColor: '#365b3b', fillOpacity: .78, weight: 1 };
        return kind === 'major' ? { color: '#b9c3bc', weight: 5, opacity: .85 } : { color: '#718078', weight: 2, opacity: .8 };
      },
      pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 4, color: '#d7e6dd', fillColor: '#1e2b25', fillOpacity: 1, weight: 2 }),
      onEachFeature: (feature, layer) => { if (feature.properties.name) layer.bindTooltip(feature.properties.name, { direction: 'top', offset: [0, -5] }); }
    }).addTo(map);
  } catch {
    window.dispatchEvent(new CustomEvent('saferoute:offline-map-error'));
  }
}

function addResilientBaseMap(map) {
  const providers = [
    {
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }
    },
    {
      url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors, Tiles style by HOT' }
    }
  ];
  let providerIndex = 0;
  let failures = 0;
  let baseLayer = L.tileLayer(providers[providerIndex].url, providers[providerIndex].options).addTo(map);

  baseLayer.on('tileerror', () => {
    failures++;
    // A single tile can fail transiently; change provider only after repeated failures.
    if (failures < 3 || providerIndex >= providers.length - 1) return;
    providerIndex++;
    failures = 0;
    map.removeLayer(baseLayer);
    baseLayer = L.tileLayer(providers[providerIndex].url, providers[providerIndex].options).addTo(map);
    window.dispatchEvent(new CustomEvent('saferoute:map-fallback'));
  });
}

export function addShelters(map, shelters) { return shelters.map(shelter => ({ shelter, marker: shelterMarker(shelter).addTo(map) })); }
export function setSheltersVisible(entries, visible) { entries.forEach(({ marker }) => visible ? marker.addTo(marker._map || window.safeRouteMap) : marker.remove()); }
export function setUserMarker(map, marker, latlng) { if (marker) marker.remove(); return userMarker(latlng).addTo(map); }
export { SEOUL_CITY_HALL };
