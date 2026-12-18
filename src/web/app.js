const state = {
  report: null,
  selectedId: null,
  blast: null,
  removedEdges: new Set(),
  simResult: null,
  nodes: [],
  camera: { x: 0, y: 0, zoom: 1 },
  dragNode: null,
  panning: false,
  lastMouse: { x: 0, y: 0 }
};

const canvas = document.getElementById('graphCanvas');
const ctx = canvas.getContext('2d');

async function loadReport() {
  const res = await fetch('/api/report');
  state.report = await res.json();
  state.removedEdges.clear();
  state.simResult = null;
  initGraphLayout();
  renderAll();
}

function initGraphLayout() {
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * devicePixelRatio;
  canvas.height = rect.height * devicePixelRatio;

  const groups = [...new Set(state.report.nodes.map((n) => n.group))].sort();
  const groupIndex = new Map(groups.map((g, i) => [g, i]));

  state.nodes = state.report.nodes.map((n, idx) => {
    const gIdx = groupIndex.get(n.group) || 0;
    const angle = (idx / Math.max(1, state.report.nodes.length)) * Math.PI * 2;
    return {
      ...n,
      x: 160 + gIdx * 170 + Math.cos(angle) * 45,
      y: 220 + ((idx % 6) - 2.5) * 65 + Math.sin(angle) * 30,
      vx: 0,
      vy: 0
    };
  });

  // Run lightweight force relaxation
  const posMap = new Map(state.nodes.map((n) => [n.id, n]));
  for (let step = 0; step < 90; step++) {
    for (let i = 0; i < state.nodes.length; i++) {
      for (let j = i + 1; j < state.nodes.length; j++) {
        const a = state.nodes[i];
        const b = state.nodes[j];
        const dx = b.x - a.x || 0.1;
        const dy = b.y - a.y || 0.1;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 130) {
          const force = (130 - dist) * 0.04;
          a.x -= (dx / dist) * force;
          a.y -= (dy / dist) * force;
          b.x += (dx / dist) * force;
          b.y += (dy / dist) * force;
        }
      }
    }
    for (const e of state.report.edges) {
      if (e.kind !== 'internal') continue;
      const a = posMap.get(e.from);
      const b = posMap.get(e.to);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      a.x += dx * 0.012;
      a.y += dy * 0.012;
      b.x -= dx * 0.012;
      b.y -= dy * 0.012;
    }
  }
}

function renderAll() {
  renderKpis();
  renderSidebar();
  renderMainSequenceChart();
  renderInspector();
  drawGraph();
}

function renderKpis() {
  const s = state.report.summary;
  const scoreClass = s.healthScore >= 80 ? 'badge-green' : s.healthScore >= 60 ? 'badge-yellow' : 'badge-red';
  document.getElementById('kpiStrip').innerHTML = `
    <div class="kpi-pill">Health <strong class="${scoreClass}">${s.healthScore}/100</strong></div>
    <div class="kpi-pill">Files <strong>${s.totalFiles}</strong></div>
    <div class="kpi-pill">Edges <strong>${s.totalEdges}</strong></div>
    <div class="kpi-pill">Cycles <strong class="${s.cycleCount ? 'badge-red' : 'badge-green'}">${s.cycleCount}</strong></div>
    <div class="kpi-pill">Violations <strong class="${s.ruleViolationCount ? 'badge-red' : 'badge-green'}">${s.ruleViolationCount}</strong></div>
  `;
}

function renderSidebar() {
  const search = document.getElementById('searchInput').value.toLowerCase();
  const groupSel = document.getElementById('groupFilter');
  if (groupSel.options.length <= 1) {
    const groups = [...new Set(state.report.nodes.map((n) => n.group))].sort();
    for (const g of groups) {
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = g;
      groupSel.appendChild(opt);
    }
  }
  const activeGroup = groupSel.value;

  const filtered = state.report.nodes.filter((n) =>
    n.id.toLowerCase().includes(search) && (activeGroup === 'ALL' || n.group === activeGroup)
  );
  document.getElementById('moduleCount').textContent = filtered.length;

  const list = document.getElementById('moduleList');
  list.innerHTML = '';
  for (const n of filtered) {
    const li = document.createElement('li');
    if (n.id === state.selectedId) li.classList.add('active');
    li.innerHTML = `<span>${n.id}</span><span class="muted">in:${n.fanIn}</span>`;
    li.onclick = () => selectNode(n.id);
    list.appendChild(li);
  }

  const issueList = document.getElementById('issueList');
  issueList.innerHTML = '';
  for (const c of state.report.cycles) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="badge-red">Cycle #${c.id} (${c.nodes.length})</span>`;
    li.onclick = () => selectNode(c.nodes[0]);
    issueList.appendChild(li);
  }
  for (const v of state.report.violations) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="badge-yellow">${v.rule}: ${v.from}</span>`;
    li.onclick = () => selectNode(v.from);
    issueList.appendChild(li);
  }
  if (state.report.cycles.length === 0 && state.report.violations.length === 0) {
    issueList.innerHTML = '<li class="muted">No cycles or boundary violations.</li>';
  }
}

async function selectNode(id) {
  state.selectedId = id;
  const res = await fetch(`/api/blast?file=${encodeURIComponent(id)}`);
  state.blast = res.ok ? await res.json() : null;
  renderSidebar();
  renderInspector();
  drawGraph();
}

function renderInspector() {
  const el = document.getElementById('nodeInspector');
  const node = state.report.nodes.find((n) => n.id === state.selectedId);
  if (!node) {
    el.textContent = 'Click any module in the graph or list to inspect coupling metrics and blast radius.';
    return;
  }

  const blastCount = state.blast ? state.blast.totalImpacted : node.blastRadius;
  el.innerHTML = `
    <div style="font-family: ui-monospace, monospace; font-size: 12px; font-weight: 700; word-break: break-all;">${node.id}</div>
    <div class="metric-grid">
      <div class="metric-box"><div class="muted">Fan-In / Fan-Out</div><div class="val">${node.fanIn} / ${node.fanOut}</div></div>
      <div class="metric-box"><div class="muted">Blast Radius</div><div class="val">${blastCount} files</div></div>
      <div class="metric-box"><div class="muted">Instability (I)</div><div class="val">${node.instability}</div></div>
      <div class="metric-box"><div class="muted">Distance (D)</div><div class="val">${node.distance}</div></div>
      <div class="metric-box"><div class="muted">Centrality</div><div class="val">${node.centrality}</div></div>
      <div class="metric-box"><div class="muted">LOC / Zone</div><div class="val">${node.loc} (${node.zone})</div></div>
    </div>
  `;

  const edgeList = document.getElementById('simEdgeList');
  edgeList.innerHTML = '';
  const outgoing = state.report.edges.filter((e) => e.kind === 'internal' && e.from === node.id);
  for (const e of outgoing) {
    const key = `${e.from}->${e.to}`;
    const removed = state.removedEdges.has(key);
    const li = document.createElement('li');
    li.innerHTML = `<span style="text-decoration:${removed ? 'line-through' : 'none'}">→ ${e.to}</span><span>${removed ? 'Restore' : 'Cut'}</span>`;
    li.onclick = () => toggleSimEdge(key);
    edgeList.appendChild(li);
  }
  if (outgoing.length === 0) {
    edgeList.innerHTML = '<li class="muted">No outgoing internal edges.</li>';
  }
}

async function toggleSimEdge(key) {
  if (state.removedEdges.has(key)) state.removedEdges.delete(key);
  else state.removedEdges.add(key);

  const removeEdges = [...state.removedEdges].map((k) => {
    const [from, to] = k.split('->');
    return { from, to };
  });

  const res = await fetch('/api/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ removeEdges })
  });
  state.simResult = await res.json();
  const simEl = document.getElementById('simSummary');
  if (removeEdges.length === 0) {
    simEl.textContent = 'Select a module and toggle outgoing edges to simulate breaking dependencies.';
  } else {
    const d = state.simResult.delta.healthScore;
    simEl.innerHTML = `Projected Health: <strong>${state.simResult.after.healthScore}/100</strong> (${d >= 0 ? '+' : ''}${d}) • Cycles Resolved: <strong>${state.simResult.delta.cyclesResolved}</strong>`;
  }
  renderInspector();
  drawGraph();
}

function renderMainSequenceChart() {
  const svg = document.getElementById('mainSeqChart');
  const pad = 28;
  const w = 260 - pad * 2;
  const h = 220 - pad * 2;
  let content = `
    <line x1="${pad}" y1="${pad}" x2="${pad}" y2="${pad + h}" stroke="#475569" />
    <line x1="${pad}" y1="${pad + h}" x2="${pad + w}" y2="${pad + h}" stroke="#475569" />
    <line x1="${pad}" y1="${pad}" x2="${pad + w}" y2="${pad + h}" stroke="#38bdf8" stroke-dasharray="4 3" stroke-opacity="0.6" />
    <text x="${pad + w / 2}" y="212" fill="#94a3b8" font-size="10" text-anchor="middle">Instability (I)</text>
    <text x="10" y="${pad + h / 2}" fill="#94a3b8" font-size="10" transform="rotate(-90 10 ${pad + h / 2})" text-anchor="middle">Abstractness (A)</text>
  `;
  for (const n of state.report.nodes) {
    const cx = pad + n.instability * w;
    const cy = pad + (1 - n.abstractness) * h;
    const color = n.id === state.selectedId ? '#38bdf8' : n.zone === 'pain' ? '#ef4444' : '#22c55e';
    content += `<circle cx="${cx}" cy="${cy}" r="${n.id === state.selectedId ? 5 : 3}" fill="${color}" opacity="0.85"><title>${n.id} (I=${n.instability}, A=${n.abstractness})</title></circle>`;
  }
  svg.innerHTML = content;
}

function drawGraph() {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.scale(devicePixelRatio, devicePixelRatio);
  ctx.translate(state.camera.x, state.camera.y);
  ctx.scale(state.camera.zoom, state.camera.zoom);

  const posMap = new Map(state.nodes.map((n) => [n.id, n]));
  const impactedSet = new Set(state.blast ? state.blast.transitiveDependents : []);
  const directSet = new Set(state.blast ? state.blast.directDependents : []);

  for (const e of state.report.edges) {
    if (e.kind !== 'internal') continue;
    const key = `${e.from}->${e.to}`;
    if (state.removedEdges.has(key)) continue;
    const a = posMap.get(e.from);
    const b = posMap.get(e.to);
    if (!a || !b) continue;

    const isHighlighted = state.selectedId && (e.from === state.selectedId || e.to === state.selectedId);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.strokeStyle = isHighlighted ? '#38bdf8' : 'rgba(100, 116, 139, 0.35)';
    ctx.lineWidth = isHighlighted ? 2 : 1;
    ctx.stroke();
  }

  for (const n of state.nodes) {
    const isSelected = n.id === state.selectedId;
    const isDirect = directSet.has(n.id);
    const isImpacted = impactedSet.has(n.id);

    ctx.beginPath();
    const r = 7 + Math.min(8, n.fanIn * 1.2);
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
    ctx.fillStyle = isSelected
      ? '#38bdf8'
      : n.inCycle
        ? '#ef4444'
        : isDirect
          ? '#f97316'
          : isImpacted
            ? '#eab308'
            : '#1e293b';
    ctx.fill();
    ctx.lineWidth = isSelected ? 2.5 : 1.5;
    ctx.strokeStyle = isSelected ? '#f8fafc' : '#64748b';
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(n.id.split('/').pop(), n.x + r + 5, n.y + 3);
  }

  ctx.restore();
}

function screenToWorld(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (clientX - rect.left - state.camera.x) / state.camera.zoom,
    y: (clientY - rect.top - state.camera.y) / state.camera.zoom
  };
}

canvas.addEventListener('mousedown', (ev) => {
  const pt = screenToWorld(ev.clientX, ev.clientY);
  const hit = state.nodes.find((n) => Math.hypot(n.x - pt.x, n.y - pt.y) < 16);
  state.lastMouse = { x: ev.clientX, y: ev.clientY };
  if (hit) {
    state.dragNode = hit;
    selectNode(hit.id);
  } else {
    state.panning = true;
  }
});

window.addEventListener('mousemove', (ev) => {
  if (state.dragNode) {
    const pt = screenToWorld(ev.clientX, ev.clientY);
    state.dragNode.x = pt.x;
    state.dragNode.y = pt.y;
    drawGraph();
  } else if (state.panning) {
    state.camera.x += ev.clientX - state.lastMouse.x;
    state.camera.y += ev.clientY - state.lastMouse.y;
    state.lastMouse = { x: ev.clientX, y: ev.clientY };
    drawGraph();
  }
});

window.addEventListener('mouseup', () => {
  state.dragNode = null;
  state.panning = false;
});

canvas.addEventListener('wheel', (ev) => {
  ev.preventDefault();
  const factor = ev.deltaY < 0 ? 1.1 : 0.9;
  state.camera.zoom = Math.max(0.3, Math.min(3, state.camera.zoom * factor));
  drawGraph();
});

document.getElementById('searchInput').addEventListener('input', renderSidebar);
document.getElementById('groupFilter').addEventListener('change', renderSidebar);
document.getElementById('resetZoomBtn').addEventListener('click', () => {
  state.camera = { x: 0, y: 0, zoom: 1 };
  drawGraph();
});
document.getElementById('rescanBtn').addEventListener('click', async () => {
  const res = await fetch('/api/rescan', { method: 'POST' });
  state.report = await res.json();
  initGraphLayout();
  renderAll();
});

window.addEventListener('resize', () => {
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * devicePixelRatio;
  canvas.height = rect.height * devicePixelRatio;
  drawGraph();
});

loadReport();
