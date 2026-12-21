"use strict";

const STAGES = { document: "1 · Documents", search: "2 · Search", answer: "3 · Answer", guard: "4 · Guard" };
const GROUPS = ["One known fault", "Two faults at once", "Mild fault", "The system's own mistake"];
const COLORS = { ok: "var(--good)", no: "var(--bad)", some: "var(--maybe)" };
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let data, group = GROUPS[0], current = null;

/* ---------- how a case is judged ---------- */
function named(c) {
  return c.blamed || c.suspects || [];
}

function outcome(c) {
  const n = named(c);
  if (c.group === "The system's own mistake") {
    if (!c.verdict) return ["some", "Not sure"];
    return c.stage === c.label ? ["ok", "Agrees with the hand label"] : ["no", `Hand label says ${c.label}`];
  }
  if (!n.length) return ["some", "Not sure"];
  if (c.group === "Two faults at once") {
    if (n.some((x) => !c.truth.includes(x))) return ["no", "A part that was not broken"];
    return n.length === c.truth.length ? ["ok", "Both faults found"] : ["some", "One of the two faults"];
  }
  const t = c.truth[0];
  if (n.length === 1) return n[0] === t ? ["ok", "Exact part"] : ["no", "Wrong part"];
  return n.includes(t) ? ["some", `True part among ${n.length} level suspects`] : ["no", "Wrong parts"];
}

/* ---------- suspects strip ---------- */
function drawStages(c) {
  const n = c ? named(c) : [], truth = c ? c.truth : [];
  $("stages").innerHTML = Object.entries(STAGES).map(([stage, title]) => {
    const chips = Object.entries(data.suspects).filter(([, s]) => s === stage).map(([name]) => {
      const cls = n.includes(name) ? "named" : truth.includes(name) ? "truth" : "";
      return `<span class="chip ${cls}">${name}</span>`;
    }).join("");
    return `<li class="stage"><h3>${title}</h3>${chips}</li>`;
  }).join("");
}

/* ---------- case list and file ---------- */
function drawFilters() {
  $("filters").innerHTML = GROUPS.map((g) => {
    const count = data.cases.filter((c) => c.group === g).length;
    return `<button role="tab" aria-selected="${g === group}" data-g="${esc(g)}">${esc(g)}<small>${count}</small></button>`;
  }).join("");
}

function drawList() {
  const items = data.cases.filter((c) => c.group === group);
  $("list").innerHTML = items.map((c) => {
    const [cls] = outcome(c);
    return `<li><button data-i="${data.cases.indexOf(c)}" aria-current="${c === current}"><span class="dot ${cls}"></span><span>${esc(c.question)}</span></button></li>`;
  }).join("");
}

function meter(v) {
  if (v === undefined || v === null) return `<span class="tag">not asked</span>`;
  const w = Math.abs(v) * 50, left = v >= 0 ? 50 : 50 - w;
  const color = v >= 0.5 ? "var(--accent)" : v > 0 ? "#7d6a3e" : "#5b6470";
  return `<div class="meter" title="${v > 0 ? "+" : ""}${v}"><span class="zero"></span><i style="left:${left}%;width:${w}%;background:${color}"></i></div>`;
}

function drawFile(c) {
  current = c;
  const [cls, text] = outcome(c);
  const n = named(c);
  const truth = c.group === "The system's own mistake"
    ? `Hand label: lost in <b>${esc(c.label)}</b> (${esc(c.why)})`
    : `Broken on purpose: <b>${c.truth.join(" + ")}</b>`;
  const rows = Object.keys(data.suspects).map((s) => `<tr><td>${s}</td><td>${meter(c.enough[s])}</td><td>${meter(c.needed[s])}</td></tr>`).join("");
  const rule = c.rule ? ` · simple rule said: ${esc(c.rule)}` : "";
  $("file").innerHTML = `
    <span class="tag">${esc(c.group)}</span>
    <h3>${esc(c.question)}</h3>
    <dl class="qa">
      <dt>Expected</dt><dd><code>${c.accepted.map(esc).join("</code> or <code>")}</code></dd>
      <dt>System said</dt><dd class="wrong">${esc(c.answer)}</dd>
      <dt>Truth</dt><dd>${truth}</dd>
    </dl>
    <div class="verdict" style="border-color:${COLORS[cls]}">
      Detective: <b>${n.length ? n.join(", ") : "not sure"}</b>
      <span class="badge" style="background:${COLORS[cls]}">${esc(text)}</span>
    </div>
    <table class="evidence">
      <thead><tr><th>Suspect</th><th>Enough: swap only this part</th><th>Needed: swap all but this</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="explain">A bar to the right means the share of right answers went up. "Needed" is only asked when one swap alone does not settle it.</p>
    <p class="meta">${c.replays} replays · ${c.seconds} s on a laptop GPU · wrong ${Math.round((1 - c.before) * 100)}% of the time before the swaps${rule}</p>`;
  drawStages(c);
  drawList();
}

$("filters").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  group = b.dataset.g;
  drawFilters();
  drawFile(data.cases.find((c) => c.group === group));
});
$("list").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b) drawFile(data.cases[+b.dataset.i]);
});

/* ---------- sampling lab: the same steps as rag/sampler.py ---------- */
const WORDS = ["None", "0", "False", "''", "null", "an", "Optional", "the"];
const LOGITS = [4.2, 2.6, 2.3, 1.7, 1.2, 0.8, 0.5, 0.1];

function distribution(t, k, p) {
  let ids = LOGITS.map((_, i) => i).sort((a, b) => LOGITS[b] - LOGITS[a]);
  if (t <= 0) return new Map([[ids[0], 1]]);
  if (k > 0) ids = ids.slice(0, k);
  const z = ids.map((i) => LOGITS[i] / t), m = Math.max(...z);
  let probs = z.map((v) => Math.exp(v - m));
  let sum = probs.reduce((a, b) => a + b, 0);
  probs = probs.map((v) => v / sum);
  if (p < 1) {
    let acc = 0, keep = probs.length;
    for (let j = 0; j < probs.length; j++) { acc += probs[j]; if (acc >= p) { keep = j + 1; break; } }
    ids = ids.slice(0, keep); probs = probs.slice(0, keep);
    sum = probs.reduce((a, b) => a + b, 0);
    probs = probs.map((v) => v / sum);
  }
  return new Map(ids.map((i, j) => [i, probs[j]]));
}

function settings() {
  return [+$("t").value, +$("k").value, +$("p").value];
}

function drawBars() {
  const [t, k, p] = settings();
  $("t-out").textContent = t.toFixed(2);
  $("k-out").textContent = k ? k : "off";
  $("p-out").textContent = p.toFixed(2);
  const d = distribution(t, k, p);
  $("bars").innerHTML = WORDS.map((w, i) => {
    const v = d.get(i) || 0;
    return `<div class="bar-row ${v ? "" : "out"}"><span>${esc(w)}</span><div><div class="fill" style="width:${(v * 100).toFixed(1)}%"></div></div><span>${(v * 100).toFixed(1)}%</span></div>`;
  }).join("");
}

$("draw").addEventListener("click", () => {
  const d = [...distribution(...settings())];
  const out = [];
  for (let n = 0; n < 20; n++) {
    let r = Math.random(), pick = d[d.length - 1][0];
    for (const [i, v] of d) { r -= v; if (r < 0) { pick = i; break; } }
    out.push(WORDS[pick]);
  }
  $("drawn").textContent = out.join(" · ");
});
["t", "k", "p"].forEach((id) => $(id).addEventListener("input", drawBars));

/* ---------- start ---------- */
fetch("cases.json")
  .then((r) => r.json())
  .then((d) => {
    data = d;
    drawFilters();
    drawFile(data.cases.find((c) => c.group === group));
  })
  .catch(() => { $("file").textContent = "The case files could not be loaded."; });
drawBars();
