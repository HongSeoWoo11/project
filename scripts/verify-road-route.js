const fs = require('fs');
const vm = require('vm');

const source = fs.readFileSync('script.js', 'utf8').replace(/\ninit\(\);\s*$/, '');
const shelters = JSON.parse(fs.readFileSync('data/shelters.json', 'utf8'));
const binary = fs.readFileSync('data/busan-road-network.bin');
const radians = Math.PI / 180;
const context = {
  console,
  document: { querySelector: () => null, querySelectorAll: () => [] },
  window: {},
  L: { latLng: (lat, lng) => ({ distanceTo: ([otherLat, otherLng]) => {
    const value = .5 - Math.cos((otherLat - lat) * radians) / 2 + Math.cos(lat * radians) * Math.cos(otherLat * radians) * (1 - Math.cos((otherLng - lng) * radians)) / 2;
    return 12742000 * Math.asin(Math.sqrt(value));
  } }) }
};

vm.createContext(context);
vm.runInContext(source, context);
context.binary = binary;
context.shelters = shelters;
vm.runInContext(`
  state.disasters = [];
  state.shelters = shelters;
  const buffer = binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength);
  const network = parseBundledRoadNetwork(buffer);
  const origin = { lat: 35.1796, lng: 129.0756 };
  const candidates = getCandidateShelters(origin);
  const coincident = { lat: origin.lat, lng: origin.lng };
  if (!Number.isFinite(segmentDistance(origin, coincident, coincident))) throw new Error('Coincident road endpoints must have a finite distance');
  const graph = buildWeightedGraph(network, origin, candidates);
  const result = dijkstra(graph.getEdges, graph.startId, id => graph.goals.has(id));
  if (!result.path.length) throw new Error('Expected an unobstructed route');
  state.disasters = [{ type: 'blocked', latlng: { lat: 35.31, lng: 129.24 }, radius: 150 }];
  const unrelatedGraph = buildWeightedGraph(network, origin, candidates);
  const unrelatedResult = dijkstra(unrelatedGraph.getEdges, unrelatedGraph.startId, id => unrelatedGraph.goals.has(id));
  if (!unrelatedResult.path.length) throw new Error('An unrelated blocked zone must not prevent routing');
  const blocked = { type: 'blocked', latlng: { lat: origin.lat, lng: origin.lng }, radius: 1000 };
  state.disasters = [blocked];
  const emergencyGraph = buildWeightedGraph(network, origin, candidates, { allowBlocked: true });
  const emergencyResult = dijkstra(emergencyGraph.getEdges, emergencyGraph.startId, id => emergencyGraph.goals.has(id));
  if (!emergencyResult.path.length || !calculateGraphRoute(emergencyResult.edges).blockedEdges) throw new Error('Expected the blocked-zone fallback route');
  console.log(JSON.stringify({ normalVisited: result.visited, normalPathNodes: result.path.length, unrelatedBlockedPathNodes: unrelatedResult.path.length, emergencyVisited: emergencyResult.visited, emergencyBlockedEdges: calculateGraphRoute(emergencyResult.edges).blockedEdges }));
`, context);
