"use strict";
{
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const ICE = "#dff1f7", SOFT = "#9cc3d1", PINK = "#ff2e7e", CARD = "#0a2f3d", LINE = "rgba(223,241,247,0.16)";

// The eight components, with the real settings of the normal system, its spare and the injected fault
const PARTS = [
  { id: "parser", stage: "Documents", now: "markdown", spare: "plain text", fault: "lossy: drops a third" },
  { id: "chunking", stage: "Documents", now: "sections, 180 words", spare: "windows, 220 words", fault: "windows, 30 words" },
  { id: "matching", stage: "Search", now: "meaning + keywords", spare: "meaning only", fault: "8-number vectors" },
  { id: "reranking", stage: "Search", now: "MiniLM cross-encoder", spare: "keep search order", fault: "reads 8 words only" },
  { id: "passages", stage: "Search", now: "top 5", spare: "top 8", fault: "top 1" },
  { id: "prompt", stage: "Answer", now: "grounded", spare: "cite", fault: "ignores the passages" },
  { id: "sampling", stage: "Answer", now: "T 0.2, k 40, p 0.9", spare: "greedy", fault: "T 2.0, no limits" },
  { id: "evidence", stage: "Guard", now: "relevance ≥ 1", spare: "relevance ≥ −2", fault: "relevance ≥ 8" },
];
let data = null;

/* ================= the machine ================= */
const cv = $("machine"), ctx = cv.getContext("2d");
let W = 0, H = 0, boxes = [], path = [], lengths = [], total = 0, ends = [];
let fault = -1, probe = -1, found = -1, busy = false, packets = [], results = [], spawn = 0, clock = 0, last = 0;

function layout() {
  const dpr = Math.min(2, devicePixelRatio || 1);
  W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * dpr; cv.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  boxes = []; path = [];
  if (W >= 620) { // two rows, the wire snakes back
    const pad = 16, endW = 54, gap = 14, rowY = [H * 0.27, H * 0.73];
    const bw = (W - pad * 2 - endW - gap * 4) / 4, bh = Math.min(118, H * 0.34);
    const col = (i) => pad + endW + gap + i * (bw + gap);
    PARTS.forEach((p, i) => {
      const row = i < 4 ? 0 : 1, c = row ? 3 - (i - 4) : i;
      boxes.push({ x: col(c), y: rowY[row] - bh / 2, w: bw, h: bh, cx: col(c) + bw / 2, cy: rowY[row] });
    });
    ends = [{ x: pad + endW / 2 - 6, y: rowY[0], label: "Question" }, { x: pad + endW / 2 - 6, y: rowY[1], label: "Answer" }];
    const right = W - pad + 4;
    path = [[ends[0].x, rowY[0]], [right - 20, rowY[0]], [right, rowY[0] + 20], [right, rowY[1] - 20], [right - 20, rowY[1]], [ends[1].x, rowY[1]]];
  } else { // one column for phones
    const top = 50, bottom = H - 50, bh = (bottom - top) / 8 - 10, bw = W - 32;
    PARTS.forEach((p, i) => {
      const y = top + i * (bh + 10) + 5;
      boxes.push({ x: 16, y, w: bw, h: bh, cx: W / 2, cy: y + bh / 2 });
    });
    ends = [{ x: W / 2, y: 22, label: "Question" }, { x: W / 2, y: H - 22, label: "Answer" }];
    path = [[W / 2, 22], [W / 2, H - 22]];
  }
  lengths = []; total = 0;
  for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); lengths.push(d); total += d; }
  packets = [];
}

function at(dist) {
  for (let i = 0; i < lengths.length; i++) {
    if (dist <= lengths[i]) { const k = dist / lengths[i], a = path[i], b = path[i + 1]; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
    dist -= lengths[i];
  }
  return path[path.length - 1];
}

function inside(b, x, y) { return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }

function rounded(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function drawBox(b, i) {
  const p = PARTS[i], broken = i === fault, swapped = i === probe, culprit = i === found;
  const live = broken && !(swapped && broken) && found !== i;
  ctx.save();
  if (live) { ctx.shadowColor = PINK; ctx.shadowBlur = 24 + 10 * Math.sin(clock * 6); }
  rounded(b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = culprit ? "#3a0f22" : CARD; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = broken || swapped ? 2.5 : 1.2;
  ctx.strokeStyle = broken ? PINK : swapped ? ICE : LINE;
  if (swapped && !calm) { ctx.setLineDash([8, 6]); ctx.lineDashOffset = -clock * 40; }
  ctx.stroke(); ctx.setLineDash([]);
  const small = b.h < 70, px = b.x + 14;
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  if (!small) { ctx.fillStyle = SOFT; ctx.font = "500 11px Inter, sans-serif"; ctx.fillText(p.stage, px, b.y + 22); }
  ctx.fillStyle = broken && !culprit ? PINK : ICE;
  ctx.font = `700 ${small ? 15 : 18}px 'Space Grotesk', sans-serif`;
  const nameY = small ? b.y + b.h / 2 - 2 : b.y + b.h / 2 + 4;
  ctx.fillText(p.id, px, nameY);
  const value = swapped ? `spare: ${p.spare}` : broken && !culprit ? p.fault : culprit ? `replaced by ${p.spare}` : p.now;
  ctx.font = "500 11px 'JetBrains Mono', monospace";
  ctx.fillStyle = broken && !culprit ? PINK : swapped ? ICE : SOFT;
  let v = value; while (ctx.measureText(v).width > b.w - 28 && v.length > 4) v = v.slice(0, -2) + "…";
  ctx.fillText(v, px, nameY + (small ? 17 : 22));
  if (culprit) { // a tag in the corner
    ctx.font = "700 11px Inter, sans-serif"; const t = "CULPRIT", tw = ctx.measureText(t).width + 14;
    rounded(b.x + b.w - tw - 10, b.y + 10, tw, 20, 10); ctx.fillStyle = PINK; ctx.fill();
    ctx.fillStyle = "#fff"; ctx.fillText(t, b.x + b.w - tw - 3, b.y + 24);
  }
  ctx.restore();
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; clock += dt;
  ctx.clearRect(0, 0, W, H);
  // wire
  ctx.strokeStyle = LINE; ctx.lineWidth = 2; ctx.beginPath();
  path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  // packets travel the wire and go wrong when they cross a live fault
  spawn -= dt;
  if (spawn <= 0) { packets.push({ d: 0, bad: false, seen: new Set(), wob: Math.random() * 6 }); spawn = 0.2; }
  for (const p of packets) {
    p.d += (W < 620 ? 120 : 150) * dt;
    const [x, y] = at(p.d);
    boxes.forEach((b, i) => {
      if (!p.seen.has(i) && inside(b, x, y)) {
        p.seen.add(i);
        if (i === fault && probe !== i && found !== i) p.bad = true;
      }
    });
    const off = Math.sin(p.d / 18 + p.wob) * 4, vertical = W < 620;
    ctx.fillStyle = p.bad ? PINK : ICE;
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(x + (vertical ? off : 0), y + (vertical ? 0 : off), 3.2, 0, 6.29); ctx.fill();
  }
  ctx.shadowBlur = 0;
  packets = packets.filter((p) => {
    if (p.d < total) return true;
    results.push(!p.bad); if (results.length > 30) results.shift();
    return false;
  });
  boxes.forEach(drawBox);
  // the two ends
  ends.forEach((e, i) => {
    ctx.fillStyle = i ? (results.length && results[results.length - 1] === false ? PINK : ICE) : ICE;
    ctx.beginPath(); ctx.arc(e.x, e.y, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = SOFT; ctx.font = "500 11px Inter, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(e.label, e.x + (W < 620 ? 46 : 0), e.y + (W < 620 ? 4 : 26));
  });
  const rate = results.length ? Math.round((100 * results.filter(Boolean).length) / results.length) : 100;
  $("right-rate").textContent = rate + "%";
  $("right-rate").style.color = rate < 80 ? PINK : "";
  requestAnimationFrame(frame);
}

function measured(i) {
  if (!data) return "";
  const cs = data.cases.filter((c) => c.group === "One known fault" && c.truth[0] === PARTS[i].id);
  return `Recorded run: first suspect right in ${cs.filter((c) => c.verdict === PARTS[i].id).length} of ${cs.length} cases`;
}

function setFault(i) {
  fault = i; found = -1; probe = -1; results = [];
  document.querySelectorAll("#breakers button").forEach((b, j) => b.setAttribute("aria-pressed", j === i));
  $("state").textContent = i < 0 ? "Healthy" : "Broken";
  $("measured").textContent = i < 0 ? "Pick a component" : measured(i);
  $("hint").innerHTML = i < 0 ? "Click a component to break it." : `<b>${PARTS[i].id}</b> is broken (${esc(PARTS[i].fault)}). Watch the answers turn pink, then localize it.`;
}

async function localize() {
  if (busy) return;
  busy = true; $("localize").disabled = true; $("heal").disabled = true;
  if (fault < 0) { setFault(Math.floor(Math.random() * 8)); $("hint").innerHTML = `A random component was broken. Watch the answers, then the replay.`; await wait(calm ? 0 : 2200); }
  found = -1; $("state").textContent = "Replaying";
  for (let i = 0; i < PARTS.length; i++) {
    probe = i;
    $("hint").innerHTML = `Swap <b>${PARTS[i].id}</b> for its spare (${esc(PARTS[i].spare)}). Do the answers come back?`;
    await wait(calm ? 300 : i === fault ? 2600 : 1250);
    if (i === fault) break;
  }
  found = fault; probe = -1; results = []; packets.forEach((p) => (p.bad = false));
  $("state").textContent = "Localized";
  $("hint").innerHTML = `Culprit: <b>${PARTS[fault].id}</b>. Only its spare brought the answers back. This is a simulation of the method; <a href="#cases" id="see-real">see a real recorded case</a>.`;
  $("see-real").addEventListener("click", () => openFault(PARTS[found].id));
  busy = false; $("localize").disabled = false; $("heal").disabled = false;
}

$("breakers").innerHTML = PARTS.map((p) => `<button type="button" aria-pressed="false">${p.id}</button>`).join("");
$("breakers").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || busy) return;
  const i = [...b.parentNode.children].indexOf(b); setFault(i === fault ? -1 : i);
});
cv.addEventListener("click", (e) => {
  if (busy) return;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  const i = boxes.findIndex((b) => inside(b, x, y));
  if (i >= 0) setFault(i === fault ? -1 : i);
});
$("localize").addEventListener("click", localize);
$("heal").addEventListener("click", () => { if (!busy) setFault(-1); });
new ResizeObserver(layout).observe(cv);
layout();
requestAnimationFrame(frame);

/* ================= recorded cases ================= */
const GROUPS = ["One known fault", "Two faults at once", "Mild fault", "The system's own mistake"];
let group = GROUPS[0], current = null, token = 0;
const named = (c) => c.blamed || c.suspects || [];

function outcome(c) {
  const n = named(c);
  if (c.group === GROUPS[3]) return !c.verdict ? ["some", "Not sure"] : c.stage === c.label ? ["ok", "Agrees with hand label"] : ["no", `Label says ${c.label}`];
  if (!n.length) return ["some", "Not sure"];
  if (c.group === GROUPS[1]) return n.some((x) => !c.truth.includes(x)) ? ["no", "Healthy part blamed"] : n.length === c.truth.length ? ["ok", "Both faults found"] : ["some", "One of two faults"];
  if (n.length === 1) return n[0] === c.truth[0] ? ["ok", "Exact component"] : ["no", "Wrong component"];
  return n.includes(c.truth[0]) ? ["some", `True part among ${n.length} level suspects`] : ["no", "Wrong components"];
}

function tabs() {
  $("tabs").innerHTML = GROUPS.map((g) => `<button role="tab" type="button" aria-selected="${g === group}" data-g="${esc(g)}">${esc(g)}<small>${data.cases.filter((c) => c.group === g).length}</small></button>`).join("");
}

function list() {
  const q = $("find").value.trim().toLowerCase();
  const items = data.cases.filter((c) => (q ? c.question.toLowerCase().includes(q) : c.group === group));
  $("list").innerHTML = items.map((c) => `<li><button type="button" data-i="${data.cases.indexOf(c)}" aria-current="${c === current}"><span class="pip ${outcome(c)[0]}"></span><span>${esc(c.question)}</span></button></li>`).join("") || `<li style="padding:14px;color:var(--soft)">No question matches.</li>`;
}

function row(p) {
  return `<div class="ev" id="ev-${p.id}"><span class="c">${p.id}<small>${p.stage}</small></span><span class="track"><i></i><b>·</b></span><span class="track"><i></i><b>·</b></span></div>`;
}

function fill(id, col, v) {
  const t = $(`ev-${id}`).querySelectorAll(".track")[col], i = t.querySelector("i"), b = t.querySelector("b");
  if (v === undefined || v === null) { b.textContent = "–"; return; }
  const w = Math.abs(v) * 50;
  i.style.left = `calc((100% - 40px) * ${(v >= 0 ? 50 : 50 - w) / 100})`;
  i.style.width = `calc((100% - 40px) * ${w / 100})`;
  i.classList.toggle("up", v >= 0.5);
  b.textContent = (v > 0 ? "+" : "") + Math.round(v * 100);
}

function show(c) {
  current = c;
  $("c-group").textContent = c.group;
  $("c-question").textContent = c.question;
  $("c-expected").innerHTML = c.accepted.map((a) => `<code>${esc(a)}</code>`).join(" or ");
  $("c-answer").textContent = c.answer;
  $("c-truth").innerHTML = c.group === GROUPS[3] ? `No fault injected. Hand label: lost in <b>${esc(c.label)}</b> (${esc(c.why)})` : `Broken on purpose: <b>${esc(c.truth.join(" + "))}</b>`;
  list();
  replay();
}

async function replay() {
  const c = current, me = ++token, pace = calm ? 0 : 150;
  $("evidence").innerHTML = PARTS.map(row).join("");
  $("verdict").classList.remove("show"); $("run").disabled = true;
  for (const col of [0, 1]) {
    const values = col ? c.needed : c.enough;
    for (const p of PARTS) {
      if (me !== token) return;
      const el = $(`ev-${p.id}`);
      el.classList.add("scan");
      if (col && !Object.keys(values).length) { fill(p.id, 1, null); el.classList.remove("scan"); continue; }
      await wait(pace);
      fill(p.id, col, values[p.id]);
      el.classList.remove("scan");
    }
  }
  if (me !== token) return;
  const [cls, text] = outcome(c), n = named(c);
  n.forEach((s) => $(`ev-${s}`).classList.add("named"));
  c.truth.forEach((s) => $(`ev-${s}`).classList.add("truth"));
  $("stamp").textContent = text;
  $("stamp").style.color = cls === "ok" ? "var(--ice)" : cls === "no" ? "var(--pink)" : "var(--soft)";
  $("v-named").textContent = n.length ? `Names ${n.join(" + ")}` : "Not sure";
  $("v-meta").textContent = `${c.kind}, ${c.replays} replays, ${c.seconds} s on a laptop GPU${c.rule ? `; a rule without replays said ${c.rule}` : ""}`;
  $("verdict").classList.add("show"); $("run").disabled = false;
}

function openFault(id) {
  group = GROUPS[0]; $("find").value = ""; tabs();
  show(data.cases.find((c) => c.group === group && c.truth[0] === id));
}

$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  group = b.dataset.g; $("find").value = ""; tabs();
  show(data.cases.find((c) => c.group === group));
});
$("list").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) show(data.cases[+b.dataset.i]); });
$("find").addEventListener("input", list);
$("run").addEventListener("click", replay);

function perFault() {
  $("per-fault").innerHTML = PARTS.map((p) => {
    const cs = data.cases.filter((c) => c.group === GROUPS[0] && c.truth[0] === p.id), ok = cs.filter((c) => c.verdict === p.id).length;
    return `<div class="row${ok === cs.length ? " pick" : ""}"><span>${p.id}</span><i style="--w:${(100 * ok) / cs.length}%"></i><b>${ok}/${cs.length}</b></div>`;
  }).join("");
}

fetch("cases.json?v=9").then((r) => r.json()).then((d) => {
  data = d; tabs(); perFault();
  current = data.cases[0];
  const once = new IntersectionObserver(([e]) => { if (e.isIntersecting) { show(current); once.disconnect(); } }, { threshold: 0.3 });
  once.observe($("evidence").closest(".file"));
  show(current);
  if (fault >= 0) $("measured").textContent = measured(fault);
}).catch(() => { $("c-question").textContent = "The recorded cases could not be loaded."; });

/* ================= sampling lab: the steps of rag/sampler.py ================= */
const WORDS = ["None", "0", "False", "''", "null", "an", "Optional", "the"];
const LOGITS = [4.2, 2.6, 2.3, 1.7, 1.2, 0.8, 0.5, 0.1];

function dist(t, k, p) {
  let ids = LOGITS.map((_, i) => i);
  if (t <= 0) return new Map([[0, 1]]);
  if (k > 0) ids = ids.slice(0, k);
  const z = ids.map((i) => LOGITS[i] / t), m = Math.max(...z);
  let pr = z.map((v) => Math.exp(v - m)), s = pr.reduce((a, b) => a + b, 0);
  pr = pr.map((v) => v / s);
  if (p < 1) {
    let acc = 0, keep = pr.length;
    for (let j = 0; j < pr.length; j++) { acc += pr[j]; if (acc >= p) { keep = j + 1; break; } }
    ids = ids.slice(0, keep); pr = pr.slice(0, keep); s = pr.reduce((a, b) => a + b, 0); pr = pr.map((v) => v / s);
  }
  return new Map(ids.map((i, j) => [i, pr[j]]));
}
const knobs = () => [+$("t").value, +$("k").value, +$("p").value];

function bars() {
  const [t, k, p] = knobs();
  $("t-out").textContent = t === 0 ? "0, greedy" : t.toFixed(2);
  $("k-out").textContent = k ? k : "off";
  $("p-out").textContent = p.toFixed(2);
  const d = dist(t, k, p);
  $("bars").innerHTML = WORDS.map((w, i) => { const v = d.get(i) || 0; return `<div class="bar${v ? "" : " cut"}"><span>${esc(w)}</span><i style="width:${(v * 100).toFixed(1)}%"></i><span>${(v * 100).toFixed(1)}%</span></div>`; }).join("");
}

$("draw").addEventListener("click", () => {
  const d = [...dist(...knobs())], out = [];
  for (let n = 0; n < 40; n++) {
    let r = Math.random(), pick = d[d.length - 1][0];
    for (const [i, v] of d) { r -= v; if (r < 0) { pick = i; break; } }
    out.push(WORDS[pick]);
  }
  $("drawn").innerHTML = out.map((w, n) => `<span class="${w === "None" ? "" : "first"}" style="animation-delay:${calm ? 0 : n * 25}ms">${esc(w)}</span>`).join("");
});
document.querySelector(".presets").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  const [t, k, p] = b.dataset.preset.split(",");
  $("t").value = t; $("k").value = Math.min(8, +k); $("p").value = p; bars();
});
["t", "k", "p"].forEach((id) => $(id).addEventListener("input", bars));
bars();
}
