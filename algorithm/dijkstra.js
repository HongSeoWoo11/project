// Dijkstra explores the lowest accumulated edge-cost first.
export function dijkstra(graph, startId, isGoal) {
  const queue = [{ id: startId, cost: 0 }], previous = new Map([[startId, null]]), costs = new Map([[startId, 0]]); let visited = 0;
  while (queue.length) { queue.sort((a, b) => a.cost - b.cost); const current = queue.shift(); if (current.cost !== costs.get(current.id)) continue; visited++;
    if (isGoal(current.id)) return { path: buildPath(previous, current.id), visited };
    for (const edge of graph.get(current.id) || []) { const next = current.cost + edge.cost; if (next < (costs.get(edge.to) ?? Infinity)) { costs.set(edge.to, next); previous.set(edge.to, current.id); queue.push({ id: edge.to, cost: next }); } }
  } return { path: [], visited };
}
function buildPath(previous, node) { const path = []; for (let current = node; current !== null; current = previous.get(current)) path.push(current); return path.reverse(); }
