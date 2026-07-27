// A* prioritizes accumulated risk-aware cost plus straight-line distance to a goal.
export function astar(graph, startId, goals, heuristic) {
  const queue = [{ id: startId, g: 0, f: heuristic(startId, goals) }], previous = new Map([[startId, null]]), costs = new Map([[startId, 0]]); let visited = 0;
  while (queue.length) { queue.sort((a, b) => a.f - b.f); const current = queue.shift(); if (current.g !== costs.get(current.id)) continue; visited++;
    if (goals.has(current.id)) return { path: buildPath(previous, current.id), visited };
    for (const edge of graph.get(current.id) || []) { const next = current.g + edge.cost; if (next < (costs.get(edge.to) ?? Infinity)) { costs.set(edge.to, next); previous.set(edge.to, current.id); queue.push({ id: edge.to, g: next, f: next + heuristic(edge.to, goals) }); } }
  } return { path: [], visited };
}
function buildPath(previous, node) { const path = []; for (let current = node; current !== null; current = previous.get(current)) path.push(current); return path.reverse(); }
