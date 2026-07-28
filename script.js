const BUSAN_CITY_HALL = [35.1796, 129.0756];

function createMap(onMapClick) {
  const map = L.map('map', { zoomControl: false, preferCanvas: true, minZoom: 11 }).setView(BUSAN_CITY_HALL, 14);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  addDetailedBaseMap(map);
  map.on('click', event => onMapClick(event.latlng));
  return map;
}

function addDetailedBaseMap(map) {
  const liveLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
    className: 'game-map-tiles'
  }).addTo(map);
  let failures = 0;
  liveLayer.on('tileerror', () => {
    failures++;
    if (failures < 3) return;
    map.removeLayer(liveLayer);
    showToast('상세 OSM 지도 연결이 없습니다. 인터넷 연결을 확인하세요.');
  });
  liveLayer.on('load', () => { failures = 0; });
}

function makeIcon(html, className, size, anchor) { return L.divIcon({ html, className, iconSize: size, iconAnchor: anchor, popupAnchor: [0, -18] }); }
function shelterMarker(shelter) {
  return L.marker([shelter.lat, shelter.lng], { icon: makeIcon('🏥', 'shelter-marker', [29, 29], [15, 15]) })
    .bindTooltip(shelter.name, { permanent: true, direction: 'top', offset: [0, -17], className: 'shelter-name-label' })
    .bindPopup(`<b>${shelter.name}</b><br>${shelter.address}<br><small>수용인원 ${shelter.capacity.toLocaleString()}명 · ${shelter.type}</small>`);
}
function addShelters(map, shelters) { return shelters.map(shelter => ({ shelter, marker: shelterMarker(shelter).addTo(map) })); }
function setUserMarker(map, marker, latlng) { if (marker) marker.remove(); return L.marker(latlng, { icon: makeIcon('', 'user-marker', [18, 18], [9, 9]) }).bindPopup('<b>현재 위치</b><br>대피 경로 출발 지점').addTo(map); }

function tracePath(previous, node) { const path = [], edges = []; for (let current = node; current !== null;) { path.push(current); const step = previous.get(current); if (step?.edge) edges.push(step.edge); current = step?.id ?? null; } return { path: path.reverse(), edges: edges.reverse() }; }
class MinPriorityQueue { constructor() { this.items = []; } push(item) { this.items.push(item); let index = this.items.length - 1; while (index > 0) { const parent = Math.floor((index - 1) / 2); if (this.items[parent].cost <= item.cost) break; this.items[index] = this.items[parent]; index = parent; } this.items[index] = item; } pop() { if (!this.items.length) return null; const first = this.items[0], last = this.items.pop(); if (this.items.length) { let index = 0; while (index * 2 + 1 < this.items.length) { let child = index * 2 + 1; if (child + 1 < this.items.length && this.items[child + 1].cost < this.items[child].cost) child++; if (this.items[child].cost >= last.cost) break; this.items[index] = this.items[child]; index = child; } this.items[index] = last; } return first; } get length() { return this.items.length; } }
function dijkstra(getEdges, startId, isGoal) { const queue = new MinPriorityQueue(), previous = new Map([[startId, null]]), costs = new Map([[startId, 0]]); queue.push({ id: startId, cost: 0 }); let visited = 0; while (queue.length) { const current = queue.pop(); if (current.cost !== costs.get(current.id)) continue; visited++; if (isGoal(current.id)) return { ...tracePath(previous, current.id), visited, cost: current.cost }; for (const edge of getEdges(current.id)) { const next = current.cost + edge.cost; if (next < (costs.get(edge.to) ?? Infinity)) { costs.set(edge.to, next); previous.set(edge.to, { id: current.id, edge }); queue.push({ id: edge.to, cost: next }); } } } return { path: [], edges: [], visited, cost: Infinity }; }

const $ = selector => document.querySelector(selector);
const ROAD_NETWORK_URL = './data/busan-road-network.bin?v=1';
const state = { map: null, shelters: [], shelterEntries: [], user: { lat: BUSAN_CITY_HALL[0], lng: BUSAN_CITY_HALL[1] }, userMarker: null, disasters: [], mode: null, radius: 500, route: null, person: null, heatVisible: false, roadNetwork: null, roadNetworkError: null, roadNetworkPromise: null, roadNetworkStage: '파일 다운로드 중' };
const meta = { dijkstra: ['다익스트라', '내장된 부산 도로망의 정점·간선 비용을 탐색'] };

async function init() {
  if (!window.L) {
    document.querySelector('.map-area').innerHTML = '<div class="map-load-error"><b>지도를 불러올 수 없습니다</b><span>인터넷 연결 또는 CDN 접근 권한을 확인한 후 새로고침하세요.</span></div>';
    return;
  }
  state.map = createMap(handleMapClick); window.safeRouteMap = state.map;
  state.roadNetworkPromise = loadRoadNetwork();
  try {
    const shelterResponse = await fetch('./data/shelters.json');
    if (!shelterResponse.ok) throw new Error(`SHELTERS_HTTP_${shelterResponse.status}`);
    state.shelters = await shelterResponse.json();
  } catch (error) { showToast(getRoadNetworkErrorMessage(error.message)); }
  state.shelterEntries = addShelters(state.map, state.shelters); $('#shelterCount').textContent = state.shelters.length;
  state.userMarker = setUserMarker(state.map, state.userMarker, state.user);
  bindEvents(); $('#simulateBtn').disabled = true; setRoadNetworkStatus('부산 도로망 파일을 준비하고 있습니다...'); updateAlgorithmText(); setInterval(updateClock, 1000); updateClock();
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
}

function setMode(mode) { state.mode = state.mode === mode ? null : mode; document.querySelectorAll('.disaster-btn').forEach(b => b.classList.toggle('active', b.dataset.disaster === state.mode || (state.mode === 'remove' && b.id === 'removeMode'))); $('#mapInstruction').textContent = state.mode === 'remove' ? '지도에서 위험지역을 클릭하면 제거됩니다.' : state.mode ? `${({ fire: '화재', flood: '홍수', blocked: '통제구역' })[state.mode]} 발생 지점을 지도에서 선택하세요.` : '재난 유형을 선택하고 지도에서 위치를 지정하세요.'; $('#mapNote').textContent = state.mode ? '지도 위를 클릭하여 위치를 지정하세요.' : '지도 위를 클릭하여 재난 발생 지점을 추가할 수 있습니다.'; }

function handleMapClick(latlng) {
  if (!state.mode) return;
  if (state.mode === 'remove') { const hit = state.disasters.find(d => state.map.distance(latlng, d.latlng) < d.radius); if (hit) { hit.layer.remove(); state.disasters = state.disasters.filter(d => d !== hit); showToast('위험지역을 제거했습니다.'); } else showToast('제거할 위험지역을 선택하세요.'); return; }
  const styles = { fire: { color: '#ff514f', fillColor: '#ff312e', label: '화재' }, flood: { color: '#38a1ff', fillColor: '#1688ff', label: '홍수' }, blocked: { color: '#ffb637', fillColor: '#f6a300', label: '통제구역' } };
  const style = styles[state.mode]; const layer = L.circle(latlng, { radius: state.radius, color: style.color, fillColor: style.fillColor, fillOpacity: .25, weight: 2, dashArray: state.mode === 'blocked' ? '7 7' : null }).addTo(state.map).bindTooltip(`${style.label} · 반경 ${state.radius}m`, { sticky: true });
  state.disasters.push({ type: state.mode, latlng, radius: state.radius, layer }); showToast(`${style.label} 위험지역이 추가되었습니다.`); if (state.heatVisible) renderHeatmap();
}

function locateUser() { if (!navigator.geolocation) return showToast('이 브라우저에서는 위치 기능을 지원하지 않습니다.'); navigator.geolocation.getCurrentPosition(position => { state.user = { lat: position.coords.latitude, lng: position.coords.longitude }; state.userMarker = setUserMarker(state.map, state.userMarker, state.user); state.map.setView(state.user, 15); $('#locationName').textContent = '현재 GPS 위치'; $('#locationDetail').textContent = '위치 권한으로 확인됨'; showToast('현재 위치를 성공적으로 불러왔습니다.'); }, () => showToast('위치 권한이 없어 부산시청을 기본 위치로 사용합니다.'), { enableHighAccuracy: true, timeout: 8000 }); }

function edgeRisk(a, b) { return Math.round(state.disasters.reduce((risk, disaster) => { if (disaster.type === 'blocked') return risk; const distance = segmentDistance(disaster.latlng, a, b); if (distance >= disaster.radius) return risk; return risk + ({ fire: 17, flood: 12 })[disaster.type] * (1 - distance / disaster.radius); }, 0)); }
function intersectsBlocked(a, b) { return state.disasters.some(d => d.type === 'blocked' && segmentDistance(d.latlng, a, b) < d.radius); }
function segmentDistance(p, a, b) { const x = p.lng, y = p.lat, x1 = a.lng, y1 = a.lat, x2 = b.lng, y2 = b.lat; const dx = x2 - x1, dy = y2 - y1, lengthSquared = dx * dx + dy * dy; if (!lengthSquared) return meters(p, a); const t = Math.max(0, Math.min(1, ((x-x1)*dx+(y-y1)*dy)/lengthSquared)); return meters(p, { lat: y1 + t * dy, lng: x1 + t * dx }); }
function meters(a, b) { return L.latLng(a.lat, a.lng).distanceTo([b.lat, b.lng]); }

async function simulate() {
  if (!state.shelters.length) return showToast('대피소 데이터가 준비되지 않았습니다.');
  const simulateButton = $('#simulateBtn');
  simulateButton.disabled = true;
  simulateButton.querySelector('span').textContent = '부산 도로망을 준비하는 중...';
  const started = performance.now();
  try {
    const candidateShelters = getCandidateShelters(state.user);
    const roadNetwork = await getRoadNetwork();
    simulateButton.querySelector('span').textContent = '다익스트라 최단 경로 탐색 중...';
    // Blocked segments stay available with a prohibitive cost, so a route remains possible
    // when a zone covers the only connection. Dijkstra still avoids them whenever it can.
    const roadGraph = buildWeightedGraph(roadNetwork, state.user, candidateShelters, { allowBlocked: true });
    const result = dijkstra(roadGraph.getEdges, roadGraph.startId, id => roadGraph.goals.has(id));
    if (!result.path.length) throw new Error('NO_SAFE_ROAD_ROUTE');
    const pathPoints = result.path.map(id => roadGraph.getNode(id));
    const destination = roadGraph.goalShelters.get(result.path.at(-1));
    const details = calculateGraphRoute(result.edges);
    const emergencyRoute = details.blockedEdges > 0;
    drawRoute(pathPoints, result.edges); updateResults(destination, details, result.visited, performance.now() - started, emergencyRoute); animatePerson(pathPoints); renderComparison(roadGraph); showToast(emergencyRoute ? `안전 우회로가 없어 ${destination.name}까지 위험 구역 통과 가능성이 있는 비상 경로를 안내합니다.` : `가까운 대피소 ${candidateShelters.length}곳 중 ${destination.name} 경로를 찾았습니다.`);
  } catch (error) {
    console.error(`SafeRoute simulation failed during ${state.roadNetworkStage}:`, error);
    clearDisplayedRoute();
    $('#routeStatus').textContent = '안전 경로 없음';
    $('#routeStatusDetail').textContent = error.message === 'NO_SAFE_ROAD_ROUTE' ? '현재 위험 구역을 피할 수 있는 연결 경로가 없습니다.' : `${state.roadNetworkStage}: ${getRoadNetworkErrorMessage(error.message)}`;
    $('#routeRiskBar').style.width = '0';
    showToast(error.message === 'NO_SAFE_ROAD_ROUTE' ? '통제구역을 피할 수 있는 경로를 찾지 못했습니다.' : getRoadNetworkErrorMessage(error.message));
  } finally { finishSimulationButton(); }
}

function getCandidateShelters(origin, limit = 12) { return [...state.shelters].sort((a, b) => meters(origin, a) - meters(origin, b)).slice(0, limit); }
async function loadRoadNetwork() {
  try {
    state.roadNetworkStage = '도로망 파일 다운로드';
    const response = await fetch(ROAD_NETWORK_URL, { cache: 'reload' });
    if (!response.ok) throw new Error(`ROAD_NETWORK_HTTP_${response.status}`);
    state.roadNetworkStage = '도로망 바이너리 읽기';
    const buffer = await response.arrayBuffer();
    state.roadNetworkStage = '도로망 인접 목록 구성';
    const network = parseBundledRoadNetwork(buffer);
    state.roadNetwork = network;
    state.roadNetworkError = null;
    state.roadNetworkStage = '도로망 준비 완료';
    setRoadNetworkStatus(`부산 도로망 준비 완료 · ${network.nodeCount.toLocaleString()}개 정점`);
    const simulateButton = $('#simulateBtn');
    if (simulateButton) simulateButton.disabled = false;
    return network;
  } catch (error) {
    state.roadNetworkError = error.message || 'ROAD_NETWORK_FETCH_FAILED';
    console.error(`Busan road-network initialization failed during ${state.roadNetworkStage}:`, error);
    setRoadNetworkStatus(`${state.roadNetworkStage} 실패: ${state.roadNetworkError}`);
    const simulateButton = $('#simulateBtn');
    if (simulateButton) simulateButton.disabled = false;
    return null;
  }
}

function setRoadNetworkStatus(text) {
  const detail = $('#routeStatusDetail');
  if (!detail) return;
  $('#routeStatus').textContent = state.roadNetwork ? '도로망 준비 완료' : '도로망 준비 중';
  detail.textContent = text;
}

async function getRoadNetwork() {
  if (!state.roadNetwork && state.roadNetworkPromise) await state.roadNetworkPromise;
  if (!state.roadNetwork?.edgeCount) throw new Error(state.roadNetworkError || 'ROAD_NETWORK_UNAVAILABLE');
  return state.roadNetwork;
}

function getRoadNetworkErrorMessage(code) {
  if (code?.startsWith('ROAD_NETWORK_HTTP_')) return `부산 도로망 파일을 찾지 못했습니다 (HTTP ${code.split('_').at(-1)}). run-local-server.bat으로 다시 실행하세요.`;
  if (code === 'ROAD_NETWORK_UNAVAILABLE') return '부산 도로망을 아직 준비하고 있습니다. 잠시 후 다시 시도하세요.';
  if (code === 'Unsupported road network format') return '부산 도로망 파일 형식이 올바르지 않습니다. 최신 프로젝트 파일로 다시 실행하세요.';
  if (code?.startsWith('SHELTERS_HTTP_')) return `대피소 파일을 찾지 못했습니다 (HTTP ${code.split('_').at(-1)}).`;
  if (code === 'ROAD_NETWORK_FETCH_FAILED' || code === 'Failed to fetch') return '부산 도로망 파일에 연결하지 못했습니다. 서버 주소와 포트를 확인하세요.';
  return '부산 도로망 파일을 읽는 중 오류가 발생했습니다. 브라우저 콘솔의 오류 내용을 확인하세요.';
}

function parseBundledRoadNetwork(buffer) {
  const header = new DataView(buffer);
  if (buffer.byteLength < 16 || header.getUint8(0) !== 83 || header.getUint8(1) !== 82 || header.getUint8(2) !== 66 || header.getUint8(3) !== 78 || header.getUint32(4, true) !== 1) throw new Error('Unsupported road network format');
  const nodeCount = header.getUint32(8, true), edgeCount = header.getUint32(12, true);
  const nodeBytes = nodeCount * 8, edgeOffset = 16 + nodeBytes, expectedBytes = edgeOffset + edgeCount * 12;
  if (buffer.byteLength !== expectedBytes) throw new Error('Corrupt road network file');
  const coordinates = new Float32Array(buffer, 16, nodeCount * 2);
  const source = new Uint32Array(buffer, edgeOffset, edgeCount * 3);
  const counts = new Uint32Array(nodeCount);
  for (let edge = 0; edge < edgeCount; edge++) {
    const from = source[edge * 3];
    if (from >= nodeCount || source[edge * 3 + 1] >= nodeCount) throw new Error('Corrupt road network edge');
    counts[from]++;
  }
  const offsets = new Uint32Array(nodeCount + 1);
  for (let node = 0; node < nodeCount; node++) offsets[node + 1] = offsets[node] + counts[node];
  const cursor = new Uint32Array(offsets);
  const targets = new Uint32Array(edgeCount), distances = new Float32Array(edgeCount);
  for (let edge = 0; edge < edgeCount; edge++) {
    const sourceOffset = edge * 3, position = cursor[source[sourceOffset]]++;
    targets[position] = source[sourceOffset + 1];
    distances[position] = new DataView(buffer, edgeOffset + sourceOffset * 4 + 8, 4).getFloat32(0, true);
  }
  return { coordinates, offsets, targets, distances, nodeCount, edgeCount };
}

function buildWeightedGraph(network, origin, shelters, { allowBlocked = false } = {}) {
  state.roadNetworkStage = '출발지와 대피소를 도로망에 연결';
  const extraNodes = new Map();
  const extraEdges = new Map();
  const weightedEdges = new Map();
  const addExtraEdge = (from, to, a, b, distance = meters(a, b)) => {
    const blocked = intersectsBlocked(a, b);
    if (blocked && !allowBlocked) return;
    const risk = edgeRisk(a, b);
    if (!extraEdges.has(from)) extraEdges.set(from, []);
    extraEdges.get(from).push({ to, distance, risk, blocked, cost: distance + risk * 45 + (blocked ? 100000 : 0) });
  };
  const getNode = id => {
    if (extraNodes.has(id)) return extraNodes.get(id);
    return { id, lat: network.coordinates[id * 2], lng: network.coordinates[id * 2 + 1] };
  };
  const getEdges = id => {
    if (weightedEdges.has(id)) return [...weightedEdges.get(id), ...(extraEdges.get(id) || [])];
    if (typeof id !== 'number') return extraEdges.get(id) || [];
    const a = getNode(id);
    if (!a) return extraEdges.get(id) || [];
    const edges = [];
    for (let offset = network.offsets[id]; offset < network.offsets[id + 1]; offset++) {
      const to = network.targets[offset], distance = network.distances[offset], b = getNode(to);
      const blocked = intersectsBlocked(a, b);
      if (blocked && !allowBlocked) continue;
      const risk = edgeRisk(a, b);
      edges.push({ to, distance, risk, blocked, cost: distance + risk * 45 + (blocked ? 100000 : 0) });
    }
    weightedEdges.set(id, edges);
    return [...edges, ...(extraEdges.get(id) || [])];
  };
  const startId = 'start'; extraNodes.set(startId, { id: startId, ...origin });
  const startNode = findNearestRoadNode(origin, network); addExtraEdge(startId, startNode.id, origin, startNode);
  const goals = new Set(), goalShelters = new Map();
  shelters.forEach(shelter => {
    const goalId = `shelter-${shelter.id}`, roadNode = findNearestRoadNode(shelter, network);
    extraNodes.set(goalId, { id: goalId, lat: shelter.lat, lng: shelter.lng });
    addExtraEdge(roadNode.id, goalId, roadNode, shelter);
    goals.add(goalId); goalShelters.set(goalId, shelter);
  });
  state.roadNetworkStage = '다익스트라 경로 탐색';
  return { getEdges, getNode, startId, goals, goalShelters, vertexCount: network.nodeCount + extraNodes.size, edgeCount: network.edgeCount + [...extraEdges.values()].reduce((count, edges) => count + edges.length, 0) };
}

function findNearestRoadNode(point, network) { let nearest = null, nearestDistance = Infinity; for (let id = 0; id < network.nodeCount; id++) { const node = { id, lat: network.coordinates[id * 2], lng: network.coordinates[id * 2 + 1] }, distance = meters(point, node); if (distance < nearestDistance) { nearest = node; nearestDistance = distance; } } if (!nearest || nearestDistance > 350) throw new Error('ROAD_NETWORK_UNAVAILABLE'); return nearest; }

function finishSimulationButton() { const button = $('#simulateBtn'); button.disabled = false; button.querySelector('span').textContent = '경로 시뮬레이션 시작'; }

function calculateGraphRoute(edges) { const { distance, risk, blockedEdges } = edges.reduce((total, edge) => ({ distance: total.distance + edge.distance, risk: total.risk + edge.risk, blockedEdges: total.blockedEdges + (edge.blocked ? 1 : 0) }), { distance: 0, risk: 0, blockedEdges: 0 }); return { distance, risk: Math.min(100, Math.round(risk + blockedEdges * 30)), blockedEdges, time: Math.max(1, Math.round(distance / 72)) }; }
function clearDisplayedRoute() { if (state.route) state.route.remove(); if (state.person) state.person.remove(); if (state.animationFrame) cancelAnimationFrame(state.animationFrame); state.route = state.person = state.animationFrame = null; }
function drawRoute(points, edges) { if (state.route) state.route.remove(); const segments = []; let start = 0, blocked = Boolean(edges[0]?.blocked); for (let index = 1; index < points.length; index++) { const nextBlocked = Boolean(edges[index - 1]?.blocked); if (nextBlocked === blocked) continue; segments.push({ points: points.slice(start, index + 1), blocked }); start = index; blocked = nextBlocked; } segments.push({ points: points.slice(start), blocked }); state.route = L.featureGroup(segments.map(segment => L.polyline(segment.points.map(point => [point.lat, point.lng]), { color: segment.blocked ? '#ff514f' : '#00ff88', weight: 6, opacity: .95, lineCap: 'round', lineJoin: 'round', dashArray: segment.blocked ? '10 8' : null, className: segment.blocked ? 'emergency-route' : 'safe-route' }))).addTo(state.map); state.map.fitBounds(state.route.getBounds(), { padding: [70, 70], maxZoom: 15 }); }
function updateResults(shelter, details, visited, elapsed, emergencyRoute = false) { $('#shelterName').textContent = shelter.name; $('#shelterAddress').textContent = shelter.address; $('#capacityBar').style.width = '100%'; $('#capacityText').textContent = `${shelter.capacity.toLocaleString()}명 수용 가능`; $('#totalDistance').innerHTML = `${(details.distance/1000).toFixed(2)}<em>km</em>`; $('#totalTime').innerHTML = `${details.time}<em>분</em>`; $('#riskValue').innerHTML = `${details.risk}<em>/100</em>`; $('#visitedNodes').innerHTML = `${visited}<em>개</em>`; $('#executionTime').textContent = `${elapsed.toFixed(2)} ms`; $('#routeStatus').textContent = emergencyRoute ? '비상 경로 안내' : details.risk < 35 ? '안전 경로 확보' : '주의 경로 안내'; $('#routeStatusDetail').textContent = emergencyRoute ? `빨간 점선 ${details.blockedEdges}개 구간은 통제구역을 통과할 수 있습니다. 현장 상황을 반드시 확인하세요.` : details.risk < 35 ? '위험지역을 회피하는 경로입니다' : '위험지역 인근을 지나는 구간이 있습니다'; $('#routeRiskBar').style.width = `${Math.max(8, 100-details.risk)}%`; const scan = $('.scan-line'); scan.animate([{ width: '0%' }, { width: '100%' }], { duration: 500, easing: 'ease-out' }); }
function animatePerson(points) {
  if (state.person) state.person.remove();
  if (state.animationFrame) cancelAnimationFrame(state.animationFrame);
  state.person = L.marker([points[0].lat, points[0].lng], { icon: L.divIcon({ html: '🚶', className: 'person-marker', iconSize: [24, 24], iconAnchor: [12, 20] }) }).addTo(state.map);
  const lengths = [0];
  for (let index = 1; index < points.length; index++) lengths[index] = lengths[index - 1] + meters(points[index - 1], points[index]);
  const total = lengths.at(-1);
  const duration = Math.max(4000, Math.min(9000, total * 1.5));
  const started = performance.now();
  const move = now => {
    const traveled = Math.min(total, total * ((now - started) / duration));
    let index = 1;
    while (index < lengths.length && lengths[index] < traveled) index++;
    const previous = Math.max(0, index - 1), segment = Math.max(1, lengths[index] - lengths[previous]);
    const ratio = (traveled - lengths[previous]) / segment;
    const lat = points[previous].lat + (points[index].lat - points[previous].lat) * ratio;
    const lng = points[previous].lng + (points[index].lng - points[previous].lng) * ratio;
    state.person.setLatLng([lat, lng]);
    if (traveled < total) state.animationFrame = requestAnimationFrame(move);
  };
  state.animationFrame = requestAnimationFrame(move);
}
function renderComparison(roadGraph) { $('#comparisonRows').innerHTML = `<div class="comparison-row"><span>도로 정점</span><i style="width:100%"></i><b>${roadGraph.vertexCount.toLocaleString()}개</b></div><div class="comparison-row"><span>가중 간선</span><i style="width:${Math.max(15, Math.min(100, roadGraph.edgeCount / roadGraph.vertexCount * 20))}%"></i><b>${roadGraph.edgeCount.toLocaleString()}개</b></div><div class="comparison-row"><span>간선 비용</span><i style="width:72%"></i><b>거리 + 위험 x 45</b></div>`; }
function toggleHeatmap() { state.heatVisible=!state.heatVisible; $('#heatToggle').classList.toggle('active',state.heatVisible); renderHeatmap(); }
function renderHeatmap() { state.disasters.forEach(d=>d.layer.setStyle({fillOpacity:state.heatVisible?.48:.25,weight:state.heatVisible?3:2})); showToast(state.heatVisible?'위험도 히트맵을 켰습니다.':'위험도 히트맵을 껐습니다.'); }
function updateAlgorithmText(){const key=document.querySelector('input[name=algorithm]:checked').value;$('#algorithmName').textContent=meta[key][0];$('#algorithmDescription').textContent=meta[key][1];}
function reset(){state.disasters.forEach(d=>d.layer.remove());state.disasters=[];if(state.route)state.route.remove();if(state.person)state.person.remove();if(state.animationFrame)cancelAnimationFrame(state.animationFrame);state.route=state.person=state.animationFrame=null;['totalDistance','totalTime','riskValue','visitedNodes'].forEach(id=>{$(`#${id}`).innerHTML=id==='riskValue'?'--<em>/100</em>':id==='totalDistance'?'--<em>km</em>':id==='totalTime'?'--<em>분</em>':'--<em>개</em>';});$('#executionTime').textContent='-- ms';$('#shelterName').textContent='경로를 계산하세요';$('#shelterAddress').textContent='대피소가 선택되면 위치 정보가 표시됩니다.';$('#capacityBar').style.width='0';$('#capacityText').textContent='-';$('#routeStatus').textContent='대기 중';$('#routeStatusDetail').textContent='재난을 설정한 후 시뮬레이션하세요';$('#routeRiskBar').style.width='0';$('#comparisonRows').innerHTML='<span>시뮬레이션 후 알고리즘 성능을 비교합니다.</span>';setMode(null);showToast('시뮬레이션을 초기화했습니다.');}
function updateClock(){ $('#clock').textContent=new Intl.DateTimeFormat('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(new Date()); }
function showToast(text){const toast=$('#toast');toast.textContent=text;toast.classList.add('show');clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>toast.classList.remove('show'),2800)}
init();
