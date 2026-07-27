// Breadth-first search minimizes the number of graph edges, not weighted cost.
export function bfs(graph, startId, isGoal) {
  const queue = [startId];
  const previous = new Map([[startId, null]]);
  let visited = 0;
  while (queue.length) {
    const current = queue.shift();
    visited++;
    if (isGoal(current)) return { path: buildPath(previous, current), visited };
    for (const edge of graph.get(current) || []) {
      if (!previous.has(edge.to)) { previous.set(edge.to, current); queue.push(edge.to); }
    }
  }
  return { path: [], visited };
}
function buildPath(previous, node) { const path = []; for (let current = node; current !== null; current = previous.get(current)) path.push(current); return path.reverse(); }
