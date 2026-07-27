import { createMap, addShelters, setUserMarker, SEOUL_CITY_HALL } from './map/map.js';
import { bfs } from './algorithm/bfs.js';
import { dijkstra } from './algorithm/dijkstra.js';
import { astar } from './algorithm/astar.js';

const $ = selector => document.querySelector(selector);
const state = { map: null, shelters: [], shelterEntries: [], user: { lat: SEOUL_CITY_HALL[0], lng: SEOUL_CITY_HALL[1] }, userMarker: null, disasters: [], mode: null, radius: 500, route: null, person: null, heatVisible: false };
const meta = { bfs: ['BFS', '최소 이동 단계'], dijkstra: ['다익스트라', '위험도를 반영한 최적 경로 탐색'], astar: ['A*', '휴리스틱 기반 빠른 탐색'] };

async function init() {
  if (!window.L) {
    document.querySelector('.map-area').innerHTML = '<div class="map-load-error"><b>지도를 불러올 수 없습니다</b><span>인터넷 연결 또는 CDN 접근 권한을 확인한 후 새로고침하세요.</span></div>';
    return;
  }
  state.map = createMap(handleMapClick); window.safeRouteMap = state.map;
  try { const response = await fetch('./data/shelters.json'); if (!response.ok) throw new Error('Shelter data request failed'); state.shelters = await response.json(); } catch { showToast('대피소 데이터를 불러오지 못했습니다. 웹 서버에서 실행 중인지 확인하세요.'); }
  state.shelterEntries = addShelters(state.map, state.shelters); $('#shelterCount').textContent = state.shelters.length;
  state.userMarker = setUserMarker(state.map, state.userMarker, state.user);
  bindEvents(); updateAlgorithmText(); setInterval(updateClock, 1000); updateClock();
}

function bindEvents() {
  document.querySelectorAll('[data-disaster]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.disaster)));
  $('#removeMode').addEventListener('click', () => setMode('remove'));
  $('#radiusRange').addEventListener('input', e => { state.radius = +e.target.value; $('#radiusValue').textContent = `${state.radius}m`; });
  $('#shelterToggle').addEventListener('change', e => state.shelterEntries.forEach(({ marker }) => e.target.checked ? marker.addTo(state.map) : marker.remove()));
  $('#heatToggle').addEventListener('click', toggleHeatmap);
  $('#locateBtn').addEventListener('click', locateUser);
  $('#simulateBtn').addEventListener('click', simulate);
  $('#resetBtn').addEventListener('click', reset);
  document.querySelectorAll('input[name=algorithm]').forEach(input => input.addEventListener('change', updateAlgorithmText));
}

function setMode(mode) { state.mode = state.mode === mode ? null : mode; document.querySelectorAll('.disaster-btn').forEach(b => b.classList.toggle('active', b.dataset.disaster === state.mode || (state.mode === 'remove' && b.id === 'removeMode'))); $('#mapInstruction').textContent = state.mode === 'remove' ? '지도에서 위험지역을 클릭하면 제거됩니다.' : state.mode ? `${({ fire: '화재', flood: '홍수', blocked: '통제구역' })[state.mode]} 발생 지점을 지도에서 선택하세요.` : '재난 유형을 선택하고 지도에서 위치를 지정하세요.'; $('#mapNote').textContent = state.mode ? '지도 위를 클릭하여 위치를 지정하세요.' : '지도 위를 클릭하여 재난 발생 지점을 추가할 수 있습니다.'; }

function handleMapClick(latlng) {
  if (!state.mode) return;
  if (state.mode === 'remove') { const hit = state.disasters.find(d => state.map.distance(latlng, d.latlng) < d.radius); if (hit) { hit.layer.remove(); state.disasters = state.disasters.filter(d => d !== hit); showToast('위험지역을 제거했습니다.'); } else showToast('제거할 위험지역을 선택하세요.'); return; }
  const styles = { fire: { color: '#ff514f', fillColor: '#ff312e', label: '화재' }, flood: { color: '#38a1ff', fillColor: '#1688ff', label: '홍수' }, blocked: { color: '#ffb637', fillColor: '#f6a300', label: '통제구역' } };
  const style = styles[state.mode]; const layer = L.circle(latlng, { radius: state.radius, color: style.color, fillColor: style.fillColor, fillOpacity: .25, weight: 2, dashArray: state.mode === 'blocked' ? '7 7' : null }).addTo(state.map).bindTooltip(`${style.label} · 반경 ${state.radius}m`, { sticky: true });
  state.disasters.push({ type: state.mode, latlng, radius: state.radius, layer }); showToast(`${style.label} 위험지역이 추가되었습니다.`); if (state.heatVisible) renderHeatmap();
}

function locateUser() { if (!navigator.geolocation) return showToast('이 브라우저에서는 위치 기능을 지원하지 않습니다.'); navigator.geolocation.getCurrentPosition(position => { state.user = { lat: position.coords.latitude, lng: position.coords.longitude }; state.userMarker = setUserMarker(state.map, state.userMarker, state.user); state.map.setView(state.user, 15); $('#locationName').textContent = '현재 GPS 위치'; $('#locationDetail').textContent = '위치 권한으로 확인됨'; $('#coordinateText').textContent = `${state.user.lat.toFixed(4)}° N, ${state.user.lng.toFixed(4)}° E`; showToast('현재 위치를 성공적으로 불러왔습니다.'); }, () => showToast('위치 권한이 없어 서울시청을 기본 위치로 사용합니다.'), { enableHighAccuracy: true, timeout: 8000 }); }

function buildGraph() {
  const importantPoints = [{ id: 'start', ...state.user }, ...state.shelters.map(s => ({ id: s.id, lat: s.lat, lng: s.lng, shelter: s }))];
  const lats = importantPoints.map(p => p.lat), lngs = importantPoints.map(p => p.lng);
  const padding = .006, rows = 6, columns = 6, mesh = [];
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) mesh.push({ id: `mesh-${row}-${column}`, lat: Math.min(...lats) - padding + (Math.max(...lats) - Math.min(...lats) + padding * 2) * row / (rows - 1), lng: Math.min(...lngs) - padding + (Math.max(...lngs) - Math.min(...lngs) + padding * 2) * column / (columns - 1) });
  const points = [...importantPoints, ...mesh];
  // The local navigation mesh keeps the demo API-free while allowing routes to bend around hazards.
  const graph = new Map(points.map(point => [point.id, []]));
  points.forEach(point => points.filter(other => other !== point).sort((a, b) => meters(point, a) - meters(point, b)).slice(0, 5).forEach(other => { const distance = meters(point, other); const risk = edgeRisk(point, other); const blocked = intersectsBlocked(point, other); const cost = distance + risk * 5 + (blocked ? 10000 : 0); graph.get(point.id).push({ to: other.id, cost, distance, risk, blocked }); }));
  return { graph, points };
}

function edgeRisk(a, b) { const samples = 12; let risk = 0; for (let i = 0; i <= samples; i++) { const point = { lat: a.lat + (b.lat - a.lat) * i / samples, lng: a.lng + (b.lng - a.lng) * i / samples }; state.disasters.forEach(d => { const distance = meters(point, d.latlng); if (distance < d.radius) risk += ({ fire: 17, flood: 12, blocked: 40 })[d.type] * (1 - distance / d.radius); }); } return Math.round(risk / (samples + 1)); }
function intersectsBlocked(a, b) { return state.disasters.some(d => d.type === 'blocked' && segmentDistance(d.latlng, a, b) < d.radius); }
function segmentDistance(p, a, b) { const x = p.lng, y = p.lat, x1 = a.lng, y1 = a.lat, x2 = b.lng, y2 = b.lat; const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy))); return meters(p, { lat: y1 + t * dy, lng: x1 + t * dx }); }
function meters(a, b) { return L.latLng(a.lat, a.lng).distanceTo([b.lat, b.lng]); }

function simulate() {
  if (!state.shelters.length) return showToast('대피소 데이터가 준비되지 않았습니다.');
  const algorithm = document.querySelector('input[name=algorithm]:checked').value; const { graph, points } = buildGraph(); const goals = new Set(state.shelters.map(s => s.id)); const started = performance.now();
  const result = algorithm === 'bfs' ? bfs(graph, 'start', id => goals.has(id)) : algorithm === 'dijkstra' ? dijkstra(graph, 'start', id => goals.has(id)) : astar(graph, 'start', goals, (id, targetIds) => Math.min(...[...targetIds].map(goal => meters(points.find(p => p.id === id), points.find(p => p.id === goal))));
  const elapsed = performance.now() - started; if (!result.path.length) return showToast('안전한 경로를 찾지 못했습니다.');
  const pathPoints = result.path.map(id => points.find(point => point.id === id)); const destination = pathPoints.at(-1).shelter; const details = calculateRoute(pathPoints);
  drawRoute(pathPoints); updateResults(destination, details, result.visited, elapsed); animatePerson(pathPoints); renderComparison(graph, points, goals); showToast(`${destination.name}까지 안전 경로를 계산했습니다.`);
}

function calculateRoute(points) { let distance = 0, risk = 0; for (let i = 0; i < points.length - 1; i++) { distance += meters(points[i], points[i+1]); risk += edgeRisk(points[i], points[i+1]); } return { distance, risk: Math.min(100, Math.round(risk)), time: Math.max(1, Math.round(distance / 72)) }; }
function drawRoute(points) { if (state.route) state.route.remove(); state.route = L.polyline(points.map(p => [p.lat, p.lng]), { color: '#00ff88', weight: 6, opacity: .95, lineCap: 'round', lineJoin: 'round', className: 'safe-route' }).addTo(state.map); state.map.fitBounds(state.route.getBounds(), { padding: [70, 70], maxZoom: 15 }); }
function updateResults(shelter, details, visited, elapsed) { $('#shelterName').textContent = shelter.name; $('#shelterAddress').textContent = shelter.address; const percent = Math.round(shelter.occupied / shelter.capacity * 100); $('#capacityBar').style.width = `${percent}%`; $('#capacityText').textContent = `${shelter.capacity-shelter.occupied}명 여유`; $('#totalDistance').innerHTML = `${(details.distance/1000).toFixed(2)}<em>km</em>`; $('#totalTime').innerHTML = `${details.time}<em>분</em>`; $('#riskValue').innerHTML = `${details.risk}<em>/100</em>`; $('#visitedNodes').innerHTML = `${visited}<em>개</em>`; $('#executionTime').textContent = `${elapsed.toFixed(2)} ms`; $('#routeStatus').textContent = details.risk < 35 ? '안전 경로 확보' : '주의 경로 안내'; $('#routeStatusDetail').textContent = details.risk < 35 ? '위험지역을 회피하는 경로입니다' : '위험지역 인근을 지나는 구간이 있습니다'; $('#routeRiskBar').style.width = `${Math.max(8, 100-details.risk)}%`; const scan = $('.scan-line'); scan.animate([{ width: '0%' }, { width: '100%' }], { duration: 500, easing: 'ease-out' }); }
function animatePerson(points) { if (state.person) state.person.remove(); state.person = L.marker([points[0].lat, points[0].lng], { icon: L.divIcon({ html: '🚶', className: 'person-marker', iconSize: [24, 24], iconAnchor: [12, 20] }) }).addTo(state.map); const path = []; for(let i=0;i<points.length-1;i++) for(let s=0;s<=70;s++) path.push([points[i].lat+(points[i+1].lat-points[i].lat)*s/70,points[i].lng+(points[i+1].lng-points[i].lng)*s/70]); let index=0; const move=()=>{if(!state.person||index>=path.length)return;state.person.setLatLng(path[index++]);setTimeout(move,25)};move(); }
function renderComparison(graph, points, goals) { const outcomes = [['BFS', bfs(graph,'start',id=>goals.has(id))], ['다익스트라', dijkstra(graph,'start',id=>goals.has(id))], ['A*', astar(graph,'start',goals,(id,targetIds)=>Math.min(...[...targetIds].map(goal=>meters(points.find(p=>p.id===id),points.find(p=>p.id===goal))))]]; const max=Math.max(...outcomes.map(([,r])=>r.visited)); $('#comparisonRows').innerHTML=outcomes.map(([name,result])=>`<div class="comparison-row"><span>${name}</span><i style="width:${Math.max(15,result.visited/max*100)}%"></i><b>${result.visited} nodes</b></div>`).join(''); }
function toggleHeatmap() { state.heatVisible=!state.heatVisible; $('#heatToggle').classList.toggle('active',state.heatVisible); renderHeatmap(); }
function renderHeatmap() { state.disasters.forEach(d=>d.layer.setStyle({fillOpacity:state.heatVisible?.48:.25,weight:state.heatVisible?3:2})); showToast(state.heatVisible?'위험도 히트맵을 켰습니다.':'위험도 히트맵을 껐습니다.'); }
function updateAlgorithmText(){const key=document.querySelector('input[name=algorithm]:checked').value;$('#algorithmName').textContent=meta[key][0];$('#algorithmDescription').textContent=meta[key][1];}
function reset(){state.disasters.forEach(d=>d.layer.remove());state.disasters=[];if(state.route)state.route.remove();if(state.person)state.person.remove();state.route=state.person=null;['totalDistance','totalTime','riskValue','visitedNodes'].forEach(id=>{$(`#${id}`).innerHTML=id==='riskValue'?'--<em>/100</em>':id==='totalDistance'?'--<em>km</em>':id==='totalTime'?'--<em>분</em>':'--<em>개</em>';});$('#executionTime').textContent='-- ms';$('#shelterName').textContent='경로를 계산하세요';$('#shelterAddress').textContent='대피소가 선택되면 위치 정보가 표시됩니다.';$('#capacityBar').style.width='0';$('#capacityText').textContent='-';$('#routeStatus').textContent='대기 중';$('#routeStatusDetail').textContent='재난을 설정한 후 시뮬레이션하세요';$('#routeRiskBar').style.width='0';$('#comparisonRows').innerHTML='<span>시뮬레이션 후 알고리즘 성능을 비교합니다.</span>';setMode(null);showToast('시뮬레이션을 초기화했습니다.');}
function updateClock(){ $('#clock').textContent=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date()); }
function showToast(text){const toast=$('#toast');toast.textContent=text;toast.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>toast.classList.remove('show'),2800)}
init();
