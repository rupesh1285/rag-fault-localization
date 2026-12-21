"use strict";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const GROUPS = ["One known fault", "Two faults at once", "Mild fault", "The system's own mistake"];
const ICON = { document: "i-file", search: "i-search", answer: "i-bot", guard: "i-shield" };
const COLOR = { ok: "var(--good)", no: "var(--bad)", some: "var(--maybe)" };

/* ---------- reveal on scroll, count-ups, bars ---------- */
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    const el = e.target;
    el.classList.add("in");
    el.querySelectorAll("[data-count]").forEach(countUp);
    el.querySelectorAll(".hbar i").forEach((i) => (i.style.width = i.dataset.w + "%"));
    el.querySelectorAll(".ring .fg").forEach((c) => (c.style.strokeDashoffset = c.dataset.off));
    seen.unobserve(el);
  }
}, { threshold: 0.15 });
document.querySelectorAll(".reveal, .stat").forEach((el) => seen.observe(el));

function countUp(el) {
  const end = +el.dataset.count, suffix = el.dataset.suffix || "", t0 = performance.now(), dur = still ? 0 : 1400;
  const step = (t) => {
    const k = dur ? Math.min(1, (t - t0) / dur) : 1;
    el.textContent = Math.round(end * (1 - Math.pow(1 - k, 3))) + suffix;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- hero: questions flow, a part breaks, replay finds it ---------- */
(function flow() {
  const canvas = $("flow"), ctx = canvas.getContext("2d"), caption = $("flow-caption");
  const NODES = ["Question", "Documents", "Search", "Answer", "Guard", "Reply"];
  const STAGE = ["", "parser · chunking", "matching · reranking", "prompt · sampling", "evidence", ""];
  let W, H, dpr, nodes = [], dots = [], last = 0, spawn = 0, clock = 0, fault = 2, phase = "", probe = 1;

  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pad = Math.max(42, W * 0.08);
    nodes = NODES.map((n, i) => ({ n, x: pad + (i * (W - 2 * pad)) / (NODES.length - 1), y: H * 0.4 }));
  }

  function say(text, color) {
    if (caption.textContent !== text) { caption.textContent = text; caption.style.color = color || ""; }
  }

  function schedule(t) {
    // a 12 second story that repeats with a different broken part
    const s = t % 12;
    if (s < 2.4) { phase = "healthy"; say("Questions flow through the pipeline and come out right"); }
    else if (s < 4.8) { phase = "broken"; say(`A fault is injected in ${NODES[fault].toLowerCase()}: answers come out wrong`, "var(--bad)"); }
    else if (s < 9) {
      phase = "probing";
      probe = Math.min(4, 1 + Math.floor((s - 4.8) / 1.05));
      const fixed = probe === fault;
      say(`Replay: swap ${NODES[probe].toLowerCase()} for its spare → ${fixed ? "answer becomes right" : "still wrong"}`, fixed ? "var(--good)" : "var(--cyan)");
    } else { phase = "found"; say(`Localized: ${NODES[fault].toLowerCase()} (${STAGE[fault]})`, "var(--amber)"); }
  }

  function colorAt(x) {
    const f = nodes[fault].x;
    if (phase === "healthy" || x < f) return "94,225,217";
    if (phase === "found" || (phase === "probing" && probe === fault)) return "79,209,139";
    return "255,107,107";
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now; clock += dt;
    const before = Math.floor(clock / 12);
    schedule(clock);
    if (Math.floor((clock + dt) / 12) !== before) fault = 1 + Math.floor(Math.random() * 4);

    ctx.clearRect(0, 0, W, H);
    // wire
    ctx.strokeStyle = "rgba(148,163,184,0.18)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(nodes[0].x, nodes[0].y); ctx.lineTo(nodes[5].x, nodes[5].y); ctx.stroke();

    // particles
    spawn -= dt;
    if (spawn <= 0) { dots.push({ x: nodes[0].x, a: Math.random() * 6.28, v: 70 + Math.random() * 50 }); spawn = 0.16; }
    dots = dots.filter((d) => d.x < nodes[5].x);
    for (const d of dots) {
      d.x += d.v * dt; d.a += dt * 3;
      const y = nodes[0].y + Math.sin(d.a) * 12, c = colorAt(d.x);
      ctx.fillStyle = `rgba(${c},0.9)`; ctx.shadowColor = `rgba(${c},0.9)`; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(d.x, y, 3, 0, 6.28); ctx.fill();
    }
    ctx.shadowBlur = 0;

    // nodes
    const r = Math.max(17, Math.min(34, W / 19));
    nodes.forEach((n, i) => {
      let ring = "rgba(148,163,184,0.35)", fill = "rgba(12,16,22,0.95)";
      if (i === fault && phase === "broken") ring = `rgba(255,107,107,${0.55 + 0.45 * Math.sin(clock * 8)})`;
      if (i === fault && (phase === "found" || (phase === "probing" && probe === fault))) ring = "rgba(79,209,139,1)";
      if (i === fault && phase === "probing" && probe < fault) ring = "rgba(255,107,107,0.8)";
      ctx.fillStyle = fill; ctx.strokeStyle = ring; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, 6.28); ctx.fill(); ctx.stroke();
      if (phase === "probing" && i === probe) { // scanning ring of the detective
        const k = (clock * 1.6) % 1;
        ctx.strokeStyle = `rgba(94,225,217,${1 - k})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(n.x, n.y, r + 4 + k * 16, 0, 6.28); ctx.stroke();
      }
      ctx.fillStyle = i === fault && phase !== "healthy" ? "#e8ecf1" : "#8b95a3";
      ctx.font = `600 ${W < 520 ? 10 : 13}px Inter, system-ui, sans-serif`; ctx.textAlign = "center";
      ctx.fillText(n.n, n.x, n.y + r + 20);
      if (STAGE[i] && W > 600) { ctx.fillStyle = "#6b7684"; ctx.font = "10.5px 'JetBrains Mono', monospace"; ctx.fillText(STAGE[i], n.x, n.y + r + 37); }
      ctx.fillStyle = "#cdd3db"; ctx.font = `600 ${Math.round(r * 0.62)}px 'JetBrains Mono', monospace`; ctx.fillText(i ? (i < 5 ? i : "✓") : "?", n.x, n.y + r * 0.22);
    });
    if (!still) requestAnimationFrame(frame);
  }

  size();
  addEventListener("resize", size);
  if (still) { phase = "found"; schedule(10); frame(0); } else requestAnimationFrame(frame);
})();

/* ---------- replay console ---------- */
let data, group = GROUPS[0], current = null, run = 0;

function named(c) { return c.blamed || c.suspects || []; }

function outcome(c) {
  const n = named(c);
  if (c.group === "The system's own mistake") {
    if (!c.verdict) return ["some", "Not sure"];
    return c.stage === c.label ? ["ok", "Agrees with hand label"] : ["no", `Label says ${c.label}`];
  }
  if (!n.length) return ["some", "Not sure"];
  if (c.group === "Two faults at once") {
    if (n.some((x) => !c.truth.includes(x))) return ["no", "Healthy part blamed"];
    return n.length === c.truth.length ? ["ok", "Both faults found"] : ["some", "One of two faults"];
  }
  if (n.length === 1) return n[0] === c.truth[0] ? ["ok", "Exact component"] : ["no", "Wrong component"];
  return n.includes(c.truth[0]) ? ["some", `Among ${n.length} level suspects`] : ["no", "Wrong components"];
}

function drawTabs() {
  $("tabs").innerHTML = GROUPS.map((g) => `<button role="tab" aria-selected="${g === group}" data-g="${esc(g)}">${esc(g)}<small>${data.cases.filter((c) => c.group === g).length}</small></button>`).join("");
}

function drawList() {
  const q = $("find").value.trim().toLowerCase();
  const items = data.cases.filter((c) => c.group === group && (!q || c.question.toLowerCase().includes(q)));
  $("list").innerHTML = items.map((c) => `<li><button data-i="${data.cases.indexOf(c)}" aria-current="${c === current}"><span class="dot ${outcome(c)[0]}"></span><span>${esc(c.question)}</span></button></li>`).join("")
    || `<li style="padding:14px;color:var(--dim)">No case matches.</li>`;
}

function card(s) {
  const stage = data.suspects[s];
  return `<div class="sus" id="s-${s}">
    <div class="stage">${stage}</div>
    <div class="nm"><svg><use href="#${ICON[stage]}"/></svg>${s}</div>
    <div class="mini"><span>enough</span><span class="track"><i></i></span><b>–</b></div>
    <div class="mini"><span>needed</span><span class="track"><i></i></span><b>–</b></div>
  </div>`;
}

function setBar(s, row, v) {
  const el = $(`s-${s}`).querySelectorAll(".mini")[row];
  const i = el.querySelector("i"), b = el.querySelector("b");
  if (v === undefined || v === null) { b.textContent = "·"; return; }
  const w = Math.abs(v) * 50;
  i.style.left = (v >= 0 ? 50 : 50 - w) + "%"; i.style.width = w + "%";
  i.style.background = v >= 0.5 ? "var(--amber)" : v > 0 ? "#8a7442" : "#56606c";
  b.textContent = (v > 0 ? "+" : "") + Math.round(v * 100);
}

function choose(c) {
  current = c; run++;
  const truth = c.group === "The system's own mistake" ? `No fault injected. Hand label: lost in <b>${esc(c.label)}</b> (${esc(c.why)})` : `Broken on purpose: <b>${c.truth.join(" + ")}</b>`;
  $("c-group").textContent = c.group;
  $("c-question").textContent = c.question;
  $("c-expected").innerHTML = c.accepted.map((a) => `<code>${esc(a)}</code>`).join(" or ");
  $("c-answer").textContent = c.answer;
  $("c-truth").innerHTML = truth;
  $("suspects").innerHTML = Object.keys(data.suspects).map(card).join("");
  $("verdict").hidden = true;
  $("progress").textContent = `8 suspects · wrong ${Math.round((1 - c.before) * 100)}% of the time before any swap`;
  $("run").disabled = false;
  drawList();
}

async function replay() {
  const c = current, me = ++run, names = Object.keys(data.suspects), pace = still ? 0 : 230;
  $("run").disabled = true; $("verdict").hidden = true;
  $("suspects").innerHTML = names.map(card).join("");
  for (const [row, label] of [[0, "enough"], [1, "needed"]]) {
    const values = row ? c.needed : c.enough;
    if (row && !Object.keys(values).length) { names.forEach((s) => setBar(s, 1, null)); break; }
    for (const [k, s] of names.entries()) {
      if (me !== run) return;
      const el = $(`s-${s}`);
      el.classList.add("probing");
      $("progress").textContent = `${label}: ${row ? "swap all but" : "swap only"} ${s} (${k + 1}/8)`;
      await sleep(pace);
      setBar(s, row, values[s]);
      await sleep(pace * 0.6);
      el.classList.remove("probing");
    }
  }
  if (me !== run) return;
  const [cls, text] = outcome(c), n = named(c);
  n.forEach((s) => $(`s-${s}`).classList.add("named"));
  c.truth.forEach((s) => $(`s-${s}`).classList.add("truth"));
  $("stamp").textContent = text; $("stamp").style.color = COLOR[cls];
  $("v-named").textContent = n.length ? n.join(" + ") : "not sure";
  $("v-meta").textContent = `${c.kind} · ${c.replays} replays · ${c.seconds} s on a laptop GPU${c.rule ? ` · a rule without replays said: ${c.rule}` : ""}`;
  $("verdict").hidden = false;
  $("progress").textContent = "replay finished";
  $("run").disabled = false;
}

$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  group = b.dataset.g; $("find").value = ""; drawTabs();
  choose(data.cases.find((c) => c.group === group)); replay();
});
$("list").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  choose(data.cases[+b.dataset.i]); replay();
});
$("find").addEventListener("input", drawList);
$("run").addEventListener("click", replay);

function drawFaults() {
  const order = ["parser", "chunking", "matching", "reranking", "passages", "prompt", "sampling", "evidence"], C = 2 * Math.PI * 23;
  $("faults").innerHTML = order.map((f) => {
    const cs = data.cases.filter((c) => c.group === GROUPS[0] && c.truth[0] === f);
    const ok = cs.filter((c) => c.verdict === f).length, k = cs.length ? ok / cs.length : 0;
    return `<div class="fault"><svg class="ring" viewBox="0 0 58 58"><circle class="bg" cx="29" cy="29" r="23"/><circle class="fg" cx="29" cy="29" r="23" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${C * (1 - k)}"/></svg><b>${f}</b><small>${ok} of ${cs.length}</small></div>`;
  }).join("");
}

fetch("cases.json?v=6").then((r) => r.json()).then((d) => {
  data = d;
  drawTabs(); drawFaults();
  choose(data.cases.find((c) => c.group === group));
  const once = new IntersectionObserver(([e]) => { if (e.isIntersecting) { replay(); once.disconnect(); } }, { threshold: 0.4 });
  once.observe($("case"));
  const panel = $("faults").closest(".panel");
  if (panel.classList.contains("in")) panel.querySelectorAll(".ring .fg").forEach((c) => (c.style.strokeDashoffset = c.dataset.off));
}).catch(() => { $("c-question").textContent = "The case files could not be loaded."; });

/* ---------- sampling lab: the steps of rag/sampler.py ---------- */
const WORDS = ["None", "0", "False", "''", "null", "an", "Optional", "the"];
const LOGITS = [4.2, 2.6, 2.3, 1.7, 1.2, 0.8, 0.5, 0.1];

function distribution(t, k, p) {
  let ids = LOGITS.map((_, i) => i).sort((a, b) => LOGITS[b] - LOGITS[a]);
  if (t <= 0) return new Map([[ids[0], 1]]);
  if (k > 0) ids = ids.slice(0, k);
  const z = ids.map((i) => LOGITS[i] / t), m = Math.max(...z);
  let probs = z.map((v) => Math.exp(v - m)), sum = probs.reduce((a, b) => a + b, 0);
  probs = probs.map((v) => v / sum);
  if (p < 1) {
    let acc = 0, keep = probs.length;
    for (let j = 0; j < probs.length; j++) { acc += probs[j]; if (acc >= p) { keep = j + 1; break; } }
    ids = ids.slice(0, keep); probs = probs.slice(0, keep);
    sum = probs.reduce((a, b) => a + b, 0); probs = probs.map((v) => v / sum);
  }
  return new Map(ids.map((i, j) => [i, probs[j]]));
}
const knobs = () => [+$("t").value, +$("k").value, +$("p").value];

function drawBars() {
  const [t, k, p] = knobs();
  $("t-out").textContent = t === 0 ? "0 (greedy)" : t.toFixed(2);
  $("k-out").textContent = k ? k : "off";
  $("p-out").textContent = p.toFixed(2);
  const d = distribution(t, k, p);
  $("bars").innerHTML = WORDS.map((w, i) => {
    const v = d.get(i) || 0;
    return `<div class="brow ${v ? "" : "out"}"><span>${esc(w)}</span><span class="t"><i style="width:${(v * 100).toFixed(1)}%"></i></span><span>${(v * 100).toFixed(1)}%</span></div>`;
  }).join("");
}

$("draw").addEventListener("click", () => {
  const d = [...distribution(...knobs())], words = [];
  for (let n = 0; n < 30; n++) {
    let r = Math.random(), pick = d[d.length - 1][0];
    for (const [i, v] of d) { r -= v; if (r < 0) { pick = i; break; } }
    words.push(WORDS[pick]);
  }
  $("drawn").innerHTML = words.map((w, n) => `<span style="animation-delay:${still ? 0 : n * 30}ms">${esc(w)}</span>`).join("");
  $("next-word").textContent = words[0];
});
["t", "k", "p"].forEach((id) => $(id).addEventListener("input", drawBars));
drawBars();
