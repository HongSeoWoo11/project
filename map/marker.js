export const icon = (html, className, size, anchor) => L.divIcon({ html, className, iconSize: size, iconAnchor: anchor, popupAnchor: [0, -18] });

export function shelterMarker(shelter) {
  return L.marker([shelter.lat, shelter.lng], { icon: icon('🏥', 'shelter-marker', [29, 29], [15, 15]) })
    .bindPopup(`<b>${shelter.name}</b><br>${shelter.address}<br><small>수용인원 ${shelter.capacity}명 · 현재 ${shelter.occupied}명</small>`);
}

export function userMarker(latlng) { return L.marker(latlng, { icon: icon('', 'user-marker', [18, 18], [9, 9]) }).bindPopup('<b>현재 위치</b><br>대피 경로 출발 지점'); }
