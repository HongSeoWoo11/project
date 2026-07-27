import { shelterMarker, userMarker } from './marker.js';

const SEOUL_CITY_HALL = [37.5665, 126.9780];

export function createMap(onMapClick) {
  const map = L.map('map', { zoomControl: false, preferCanvas: true }).setView(SEOUL_CITY_HALL, 15);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 20, attribution: '&copy; OpenStreetMap contributors &copy; CARTO' }).addTo(map);
  map.on('click', event => onMapClick(event.latlng));
  return map;
}

export function addShelters(map, shelters) { return shelters.map(shelter => ({ shelter, marker: shelterMarker(shelter).addTo(map) })); }
export function setSheltersVisible(entries, visible) { entries.forEach(({ marker }) => visible ? marker.addTo(marker._map || window.safeRouteMap) : marker.remove()); }
export function setUserMarker(map, marker, latlng) { if (marker) marker.remove(); return userMarker(latlng).addTo(map); }
export { SEOUL_CITY_HALL };
