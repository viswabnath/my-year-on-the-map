"""Turn an osmium geojsonseq export of ways into a small routable graph.

usage: python3 -I tools/build-net.py in.geojsonseq out.bin [tolerance_m]

Format (little endian header, then zigzag varints):
  "NET1", node count, edge count
  nodes: lon, lat in 1e-4 degrees, each as the difference from the node before
  edges: a (difference from the edge before), b - a, number of inner points,
         then inner points as differences from the point before, starting at node a
"""
import gzip, json, math, struct, sys
from collections import defaultdict

src, out = sys.argv[1], sys.argv[2]
TOL = float(sys.argv[3]) if len(sys.argv) > 3 else 250.0
Q = 1e4

lines = []
with open(src, encoding='utf-8') as f:
    for row in f:
        row = row.strip('\x1e \n')
        if not row:
            continue
        g = json.loads(row)
        if g['geometry']['type'] != 'LineString' or g.get('properties', {}).get('service') in ('yard', 'spur'):
            continue  # sidings and yard tracks are not through routes
        pts = []
        for lon, lat in g['geometry']['coordinates']:
            p = (round(lon * Q), round(lat * Q))
            if not pts or p != pts[-1]:
                pts.append(p)
        if len(pts) > 1:
            lines.append(pts)

# a vertex is a node if ways meet or end there
use = defaultdict(int)
for l in lines:
    for p in l:
        use[p] += 1
    use[l[0]] += 1
    use[l[-1]] += 1

adj = defaultdict(list)  # node -> edge ids
edges = []
def add(a, b, inner):
    adj[a].append(len(edges))
    adj[b].append(len(edges))
    edges.append([a, b, inner])

for l in lines:
    start = 0
    for i in range(1, len(l)):
        if use[l[i]] > 1 or i == len(l) - 1:
            add(l[start], l[i], l[start + 1:i])
            start = i

# join chains that only meet two at a time
for n in list(adj):
    es = adj[n]
    if len(es) != 2 or es[0] == es[1]:
        continue
    i, j = es
    e, f = edges[i], edges[j]
    if e[0] == e[1] or f[0] == f[1]:
        continue
    a, ein = (e[0], e[2]) if e[1] == n else (e[1], e[2][::-1])
    b, fin = (f[1], f[2]) if f[0] == n else (f[0], f[2][::-1])
    edges[i] = [a, b, ein + [n] + fin]
    edges[j] = None
    adj[b][adj[b].index(j)] = i
    del adj[n]

# drop small islands: they trap the route finder
parent = {}
def root(x):
    while parent.setdefault(x, x) != x:
        parent[x] = parent[parent[x]]
        x = parent[x]
    return x
live = [e for e in edges if e and e[0] != e[1]]
for a, b, _ in live:
    parent[root(a)] = root(b)
size = defaultdict(float)
def metres(p, q):
    k = math.cos(math.radians((p[1] + q[1]) / 2 / Q))
    return math.hypot((p[0] - q[0]) * k, p[1] - q[1]) / Q * 111_320
for a, b, inner in live:
    chain = [a, *inner, b]
    size[root(a)] += sum(metres(chain[i], chain[i + 1]) for i in range(len(chain) - 1))
live = [e for e in live if size[root(e[0])] > 150_000]

def simplify(chain):
    keep = [False] * len(chain)
    keep[0] = keep[-1] = True
    stack = [(0, len(chain) - 1)]
    while stack:
        i, j = stack.pop()
        p, q = chain[i], chain[j]
        k = math.cos(math.radians((p[1] + q[1]) / 2 / Q))
        dx, dy = (q[0] - p[0]) * k, q[1] - p[1]
        L = dx * dx + dy * dy
        worst, at = 0.0, None
        for m in range(i + 1, j):
            x, y = (chain[m][0] - p[0]) * k, chain[m][1] - p[1]
            t = max(0.0, min(1.0, (x * dx + y * dy) / L)) if L else 0.0
            d = math.hypot(x - t * dx, y - t * dy) / Q * 111_320
            if d > worst:
                worst, at = d, m
        if worst > TOL:
            keep[at] = True
            stack += [(i, at), (at, j)]
    return [p for p, k_ in zip(chain, keep) if k_]

# one edge between a pair of nodes is enough for drawing (dual carriageways)
best = {}
for a, b, inner in live:
    chain = [a, *inner, b]
    length = sum(metres(chain[i], chain[i + 1]) for i in range(len(chain) - 1))
    key = (min(a, b), max(a, b))
    if key not in best or length < best[key][0]:
        best[key] = (length, chain)
chains = [simplify(c) for _, c in best.values()]

# places to join or leave a long stretch: no edge longer than about 8 km
def split(chain, step=8000.0):
    pieces, cur, run = [], [chain[0]], 0.0
    for q in chain[1:]:
        p = cur[-1]; d = metres(p, q); n = max(1, math.ceil(d / step))
        for k in range(1, n + 1):
            r = q if k == n else (round(p[0] + (q[0] - p[0]) * k / n), round(p[1] + (q[1] - p[1]) * k / n))
            run += metres(cur[-1], r); cur.append(r)
            if run >= step:
                pieces.append(cur); cur, run = [r], 0.0
    if len(cur) > 1:
        pieces.append(cur)
    return pieces
chains = [c for long in chains for c in split(long) if c[0] != c[-1]]

nodes = sorted({c[0] for c in chains} | {c[-1] for c in chains}, key=lambda p: (p[1] // 2000, p[0]))
index = {p: i for i, p in enumerate(nodes)}
rows = []
for c in chains:
    if index[c[0]] > index[c[-1]]:
        c = c[::-1]
    rows.append((index[c[0]], index[c[-1]], c))
rows.sort(key=lambda r: (r[0], r[1]))

buf = bytearray(b'NET1' + struct.pack('<II', len(nodes), len(rows)))
def put(v):
    v = v * 2 if v >= 0 else -v * 2 - 1
    while v > 127:
        buf.append(v & 127 | 128)
        v >>= 7
    buf.append(v)
px = py = 0
for x, y in nodes:
    put(x - px); put(y - py)
    px, py = x, y
pa = 0
for a, b, c in rows:
    put(a - pa); put(b - a); put(len(c) - 2)
    pa = a
    x, y = c[0]
    for u, v in c[1:-1]:
        put(u - x); put(v - y)
        x, y = u, v

packed = gzip.compress(bytes(buf), 9)
open(out, 'wb').write(buf)
open(out + '.gz', 'wb').write(packed)
print(f'{out}: {len(nodes)} nodes, {len(rows)} edges, {len(buf) / 1e6:.2f} MB, {len(packed) / 1e6:.2f} MB gzipped')
