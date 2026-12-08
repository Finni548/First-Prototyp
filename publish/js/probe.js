/* =========================================================================
   Kernbohrung (Skizze 2A "Probe Way")
   - oben links klein: die Karte (Gebiet) – kommt aus mapview.js
   - links: Foto vom Gletscher-Gebiet mit Markierung der Bohrstelle
   - Mitte: der Eiskern als Zylinder; Ringe = Jahres-Schichten,
            das Jahr der Zeitleiste ist blau schraffiert (leuchtet)
   - rechts: echtes Foto eines Eiskerns + Tabelle "Real Data" (ein/aus)
   ========================================================================= */
window.Probe = (function () {
  const D = GLACIER_DATA;
  const NS = "http://www.w3.org/2000/svg";
  let root, svg, g = null, core = null, lens = "layers";
  // Beispiele für Ereignis-Schichten in Alpen-Eis (Jahr, Text)
  const EVENTS = [[2021, "Saharan dust, February"], [2010, "Ash, Eyjafjallajökull"], [1991, "Sulphate, Pinatubo eruption"], [1986, "Fallout, Chernobyl"], [1963, "Fallout, nuclear tests peak"], [1956, "Fallout, early nuclear tests"]];
  const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const el = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };

  // Länge & Schichten des Kerns
  function model() {
    if (core.real) {
      return {
        length: core.length,
        depthOf: core.depthYear,                 // null → schematisch
        topYear: core.id === "fh" ? 2002 : 2021,
        note: core.schematicLayers ? "Core length and drilling year are real. The position of the annual layers is schematic; depth data is still missing." : "Depth per year as a linear approximation: the top 108 m cover roughly 1943–2002."
      };
    }
    // schematischer Kern: Länge = modellierte Eisdicke an dieser Stelle im gewählten Jahr
    const frac = Math.pow(Math.max(0, D.area(g, App.state.year) / D.area(g, D.FIRST)), 1.36);
    const off = core.id === "k1" ? 1 : 0.62;
    const L = Math.max(8, Math.round(72 * Math.sqrt(g.a1973) * off * frac));
    const top = App.state.year;
    return { length: L, depthOf: (y) => (y > top ? null : (top - y) / Math.max(1, top - D.FIRST) * L * 0.9), topYear: top,
             note: "Schematic core: length from the modelled ice thickness, layers spaced evenly." };
  }

  function drawCore() {
    if (!core) return;
    const box = App.$("pr-svg").getBoundingClientRect();
    const W = box.width, H = box.height; if (!W) return;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.innerHTML = "";
    const defs = el("defs", {}, svg);
    const hatch = el("pattern", { id: "pr-hatch", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "#2e48cf", "stroke-width": 1.6 }, hatch);
    const rock = el("pattern", { id: "pr-rock", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(-45)" }, defs);
    el("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "rgba(29,35,48,.3)", "stroke-width": 1 }, rock);
    const arr = el("marker", { id: "pr-arr", viewBox: "0 0 10 10", refX: 5, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" }, defs);
    el("path", { d: "M0,0 L10,5 L0,10", fill: "none", stroke: "#2a2f37", "stroke-width": 1.4 }, arr);
    const glow = el("filter", { id: "pr-glow", x: "-50%", y: "-50%", width: "200%", height: "200%" }, defs);
    el("feGaussianBlur", { stdDeviation: 4, result: "b" }, glow);
    const fm = el("feMerge", {}, glow); el("feMergeNode", { in: "b" }, fm); el("feMergeNode", { in: "SourceGraphic" }, fm);
    const body = el("linearGradient", { id: "pr-body", x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
    [["0", "#c8d3f4"], [".18", "#c8d3f4"], [".45", "#eef1fb"], [".75", "#c8d3f4"], ["1", "#7f95e3"]].forEach(([o, c]) => el("stop", { offset: o, "stop-color": c }, body));
    // Frost-Struktur und weiche Schichten wie in der DMG-Illustration
    const frost = el("filter", { id: "pr-frost", x: 0, y: 0, width: "100%", height: "100%" }, defs);
    el("feTurbulence", { type: "fractalNoise", baseFrequency: "0.9 0.35", numOctaves: 2, seed: 4 }, frost);
    el("feColorMatrix", { values: "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -0.62" }, frost);
    const soft = el("filter", { id: "pr-soft", x: "-5%", y: "-20%", width: "110%", height: "140%" }, defs);
    el("feGaussianBlur", { stdDeviation: "0.6 3" }, soft);
    // ganzer Kern leicht schräg, wie in der Illustration (Texte bleiben gerade)
    const ANG = 9, svgRoot = svg;

    const m = model();
    const ANGR = ANG * Math.PI / 180;
    // Komposition wie ein Rosetta-Bild: Kern in der Mitte, vier Ausschnitte mit Linien zu Detailfenstern
    const cx = W * 0.5, rw = Math.max(30, Math.min(48, W * 0.035)), ry = rw * 0.3;
    const y0 = 40, y1 = H - 40, cyM = (y0 + y1) / 2;
    svg = el("g", { transform: `rotate(${ANG} ${cx} ${cyM})` }, svgRoot);
    const Y = (d) => y0 + (y1 - y0) * d / m.length;
    const rot = (x, y) => { const dx = x - cx, dy = y - cyM; return [cx + dx * Math.cos(ANGR) - dy * Math.sin(ANGR), cyM + dx * Math.sin(ANGR) + dy * Math.cos(ANGR)]; };

    // Tiefen-Achse
    const ax = el("g", { class: "pr-axis" }, svg);
    const step = m.length > 300 ? 100 : m.length > 100 ? 50 : m.length > 40 ? 10 : 5;
    for (let d = 0; d <= m.length; d += step) {
      el("line", { x1: cx - rw - 22, x2: cx - rw - 15, y1: Y(d), y2: Y(d) }, ax);
      el("text", { x: cx - rw - 26, y: Y(d) + 3.5, "text-anchor": "end" }, ax).textContent = d + " m";
    }
    el("line", { x1: cx - rw - 15, x2: cx - rw - 15, y1: y0, y2: y1 }, ax);
    if (core.real ? core.toBedrock : true) el("rect", { x: cx - rw - 10, y: y1 + ry, width: rw * 2 + 20, height: 24, fill: "url(#pr-rock)" }, svg);

    // Körper des Kerns
    el("path", { class: "pr-body", d: `M${cx - rw},${y0} L${cx - rw},${y1} A${rw},${ry} 0 0 0 ${cx + rw},${y1} L${cx + rw},${y0}`, fill: "url(#pr-body)" }, svg);
    el("ellipse", { class: "pr-bottom", cx, cy: y1, rx: rw, ry }, svg);
    const clip = el("clipPath", { id: "pr-clip" }, defs);
    el("path", { d: `M${cx - rw},${y0} L${cx - rw},${y1} A${rw},${ry} 0 0 0 ${cx + rw},${y1} L${cx + rw},${y0} A${rw},${ry} 0 0 0 ${cx - rw},${y0}` }, clip);
    const inner = el("g", { "clip-path": "url(#pr-clip)" }, svg);
    const softG = el("g", { filter: "url(#pr-soft)" }, inner);
    for (let n = 0, d = 0; d < m.length; n++) {
      const h = (y1 - y0) * (0.02 + hash(n + 40) * 0.055);
      el("rect", { x: cx - rw, y: Y(d), width: rw * 2, height: h * 0.55, fill: hash(n + 90) > 0.45 ? "#ffffff" : "#7f95e3", opacity: (0.12 + hash(n + 17) * 0.35).toFixed(2) }, softG);
      d += (h / (y1 - y0)) * m.length;
    }
    el("rect", { x: cx - rw, y: y0 - ry, width: rw * 2, height: y1 - y0 + 2 * ry, filter: "url(#pr-frost)", opacity: 0.8 }, inner);

    // Jahre im Kern (Tiefe je Jahr); wenn unbekannt: gleichmässig verteilt
    const depthAt = (y) => {
      const d = m.depthOf ? m.depthOf(y) : null;
      if (d != null) return d;
      const span = core.real ? Math.max(30, m.topYear - 1900) : 56;
      return y > m.topYear ? null : (m.topYear - y) / span * m.length * 0.9;
    };
    const yrs = []; for (let y = m.topYear; y >= 1900; y--) { const d = depthAt(y); if (d == null || d > m.length) break; yrs.push([y, d]); }
    const yearAtD = (d) => { let best = yrs[0] ? yrs[0][0] : m.topYear, bd = 1e9; yrs.forEach(([y, dd]) => { const q = Math.abs(dd - d); if (q < bd) { bd = q; best = y; } }); return best; };
    const fmtM = (v) => v >= 10 ? Math.round(v) + " m" : v.toFixed(1) + " m";

    // Ausschnitte auf dem Kern: Lage (Anteil der Länge) und Detailfenster-Platz
    // Ereignis-Schicht möglichst weit unten im Kern (damit sich die Ausschnitte nicht überlagern)
    const evs = EVENTS.filter(([y]) => y <= m.topYear && depthAt(y) != null && depthAt(y) <= m.length * 0.96);
    const ev = evs.sort((a, b) => Math.abs(depthAt(a[0]) / m.length - 0.82) - Math.abs(depthAt(b[0]) / m.length - 0.82))[0];
    const segLen = Math.max(m.length * 0.075, 0.6);
    const segs = [
      { key: "layers", title: "Annual layers", at: 0.08, side: "L", row: 0,
        text: "Light and dark bands, like tree rings: dark in summer, light in winter. A thick band means a snowy year." },
      { key: "isotopes", title: "Oxygen isotopes", at: 0.27, side: "R", row: 0,
        text: "The ratio of ¹⁸O to ¹⁶O shows how warm it was when the snow fell. Blue marks hot summers." },
      { key: "bubbles", title: "Air bubbles", at: 0.46, side: "L", row: 1,
        text: "Tiny bubbles keep the air of the time the ice formed, greenhouse gases included." },
      { key: "events", title: "Event layers", at: ev ? depthAt(ev[0]) / m.length : 0.8, side: "R", row: 1,
        text: ev ? `${ev[1]}: such marked layers date the ice exactly and link cores from different sites.` : "Ash, dust and fallout leave marked layers that date the ice exactly." }
    ];
    const CAP_T = 22, CAP_B = 96;                    // Platz für Beschriftung über / Text unter jedem Fenster
    const S = Math.max(110, Math.min(232, (H - 2 * (CAP_T + CAP_B) - 16) / 2, cx - rw - 150));
    const gapX = Math.max(90, Math.min(200, cx - rw - S - 40));
    const px = { L: cx - rw - gapX - S, R: cx + rw + gapX };
    const py = [CAP_T, H - S - CAP_B];
    const over = el("g", {}, svgRoot);
    segs.forEach((sg, n) => {
      const d0 = Math.max(0, Math.min(m.length - segLen, sg.at * m.length - segLen / 2)), d1 = d0 + segLen;
      // Markierung auf dem Kern (dreht sich mit)
      const mx0 = cx - rw - 6, mx1 = cx + rw + 6, my0 = Y(d0), my1 = Y(d1);
      el("rect", { class: "pr-mark", x: mx0, y: my0, width: mx1 - mx0, height: my1 - my0 }, svg);
      const c = [rot(mx0, my0), rot(mx1, my0), rot(mx1, my1), rot(mx0, my1)];
      const X = px[sg.side], Yp = py[sg.row];
      // zwei Linien von der Markierung zum Fenster (wie im Rosetta-Bild)
      const pc = sg.side === "L" ? [[X + S, Yp], [X + S, Yp + S]] : [[X, Yp], [X, Yp + S]];
      const mc = sg.side === "L" ? [c[0], c[3]] : [c[1], c[2]];
      el("line", { class: "pr-zoom", x1: mc[0][0], y1: mc[0][1], x2: pc[0][0], y2: pc[0][1] }, over);
      el("line", { class: "pr-zoom", x1: mc[1][0], y1: mc[1][1], x2: pc[1][0], y2: pc[1][1] }, over);
      // Fenster
      const gp = el("g", {}, over);
      const cid = "pr-win" + n;
      el("rect", { x: X, y: Yp, width: S, height: S }, el("clipPath", { id: cid }, defs));
      el("rect", { class: "pr-win-bg", x: X, y: Yp, width: S, height: S }, gp);
      const inW = el("g", { "clip-path": `url(#${cid})` }, gp);
      const yA = yearAtD(d0), yB = yearAtD(d1);
      const segYrs = yrs.filter(([, d]) => d >= d0 - 1e-6 && d <= d1 + 1e-6);
      const YW = (d) => Yp + (d - d0) / (d1 - d0) * S;
      if (sg.key === "layers") {
        segYrs.forEach(([y, d], i) => {
          const dn = i + 1 < segYrs.length ? segYrs[i + 1][1] : Math.min(d1, d + (d1 - d0) / Math.max(1, segYrs.length));
          const t = YW(d), h = Math.max(4, YW(dn) - t), s = 0.35 + hash(y) * 0.3;
          el("rect", { x: X, y: t + h * (1 - s), width: S, height: h * s, fill: "#7f95e3", opacity: 0.55, filter: "url(#pr-soft)" }, inW);
          if (h > 13) el("text", { class: "pr-wt", x: X + S - 8, y: t + h * (1 - s / 2) + 3.5, "text-anchor": "end" }, inW).textContent = y;
        });
        if (!segYrs.length) for (let k = 0; k < 7; k++) el("rect", { x: X, y: Yp + k * S / 7 + S / 14, width: S, height: S / 16, fill: "#7f95e3", opacity: 0.45, filter: "url(#pr-soft)" }, inW);
      }
      if (sg.key === "isotopes") {
        segYrs.forEach(([y, d], i) => { if (D.hotSummers[y] && i + 1 < segYrs.length) el("rect", { x: X, y: YW(d), width: S, height: Math.max(3, YW(segYrs[i + 1][1]) - YW(d)), fill: "#2e48cf", opacity: 0.18 }, inW); });
        const pts = [];
        const NP = 40;
        for (let k = 0; k <= NP; k++) {
          const d = d0 + (d1 - d0) * k / NP, y = yearAtD(d);
          const v = 0.3 + (y - 1900) / 140 * 0.35 + (D.hotSummers[y] ? 0.2 : 0) + Math.sin(k * 1.9 + n) * 0.12 + (hash(k + y) - 0.5) * 0.1;
          pts.push(`${(X + 18 + Math.max(0, Math.min(1, v)) * (S - 36)).toFixed(1)},${(Yp + S * k / NP).toFixed(1)}`);
        }
        el("polyline", { points: pts.join(" "), fill: "none", stroke: "#2e48cf", "stroke-width": 1.6 }, inW);
        el("text", { class: "pr-wt", x: X + 8, y: Yp + S - 8 }, inW).textContent = "colder";
        el("text", { class: "pr-wt", x: X + S - 8, y: Yp + S - 8, "text-anchor": "end" }, inW).textContent = "warmer";
      }
      if (sg.key === "bubbles") {
        for (let k = 0; k < 70; k++) {
          const r = 1.5 + hash(k + 31) * hash(k + 7) * 7;
          el("circle", { cx: X + hash(k + 3) * S, cy: Yp + hash(k + 19) * S, r: r.toFixed(1), fill: "#ffffff", "fill-opacity": 0.55, stroke: "#2e48cf", "stroke-opacity": 0.6, "stroke-width": 0.9 }, inW);
        }
      }
      if (sg.key === "events") {
        segYrs.forEach(([y, d], i) => { if (i % 2) el("rect", { x: X, y: YW(d), width: S, height: 3, fill: "#7f95e3", opacity: 0.35, filter: "url(#pr-soft)" }, inW); });
        if (ev) {
          const t = YW(depthAt(ev[0]));
          const col = ev[1].startsWith("Fallout") ? "#2a2f37" : ev[1].startsWith("Ash") ? "#5a5f68" : "#c9a36a";
          el("rect", { x: X, y: t - 4, width: S, height: 8, fill: col, opacity: 0.85 }, inW);
          el("text", { class: "pr-wt dark", x: X + 8, y: t - 9 }, inW).textContent = `${ev[0]} · ${ev[1]}`;
        }
      }
      el("rect", { class: "pr-win", x: X, y: Yp, width: S, height: S }, gp);
      // Beschriftung: oben links Titel + Länge des Ausschnitts, unten rechts Jahre
      el("text", { class: "pr-wl", x: X, y: Yp - 8 }, gp).textContent = `${sg.title} · ${fmtM(d1 - d0)} of core`;
      const yrsTxt = yA === yB ? `≈ ${yA}` : `≈ ${Math.min(yA, yB)}–${Math.max(yA, yB)}`;
      el("text", { class: "pr-wl", x: X + S, y: Yp + S + 16, "text-anchor": "end" }, gp).textContent = `${yrsTxt} · ${fmtM(d0)} deep`;
      const fo = el("foreignObject", { x: X, y: Yp + S + 24, width: S, height: 80 }, gp);
      const div = document.createElement("div"); div.className = "pr-wtext"; div.textContent = sg.text; fo.appendChild(div);
    });

    // gewähltes Jahr als leuchtender Ring
    const yr = App.state.year, dY = depthAt(yr);
    if (dY != null && dY >= 0 && dY <= m.length && yr <= m.topYear) {
      const schematic = !core.real || !!core.schematicLayers;
      el("ellipse", { class: "pr-ring on" + (schematic ? " schem" : ""), cx, cy: Y(dY), rx: rw, ry, fill: "url(#pr-hatch)", filter: "url(#pr-glow)" }, svg);
      el("text", { class: "pr-yl on", x: cx + rw + 12, y: Y(dY) + 4 + (Y(dY) - y0 < 22 ? 14 : 0) }, svg).textContent = Y(dY) - y0 < 22 ? `${yr}, at the surface` : `${yr}, ${Math.round(dY)} m`;
    }
    // Glanz, Oberfläche, Durchmesser, Beschriftung oben/unten
    el("path", { d: `M${cx - rw},${y0} L${cx - rw},${y1}`, stroke: "#ffffff", "stroke-width": 2.2, opacity: 0.9 }, svg);
    el("path", { d: `M${cx + rw},${y0} L${cx + rw},${y1}`, stroke: "#ffffff", "stroke-width": 1.4, opacity: 0.7 }, svg);
    el("ellipse", { class: "pr-top", cx, cy: y0, rx: rw, ry }, svg);
    const dy = y0 - ry - 12;
    el("line", { class: "pr-dim", x1: cx - rw, x2: cx + rw, y1: dy, y2: dy, "marker-start": "url(#pr-arr)", "marker-end": "url(#pr-arr)" }, svg);
    el("text", { class: "pr-yl dim", x: cx + rw + 12, y: dy + 3 }, svg).textContent = "Ø 10–15 cm";
    if (!(dY != null && Y(dY) - y0 < 22 && yr <= m.topYear)) el("text", { class: "pr-yl dim", x: cx + rw + 12, y: y0 + 14 }, svg).textContent = core.real ? `Surface, drilled ${m.topYear}` : `Surface ${m.topYear}`;
    el("text", { class: "pr-yl dim", x: cx + rw + 12, y: y1 + 4 }, svg).textContent = core.real ? (core.toBedrock ? `Bedrock, ${core.length} m` : `End of core, ${core.length} m`) : `Bedrock, approx. ${m.length} m`;
    App.$("pr-after").textContent = yr > m.topYear ? `${yr} is after the ${m.topYear} drilling and not in the core.` : "";
    svg.querySelectorAll("text").forEach((tx) => tx.setAttribute("transform", `rotate(${-ANG} ${tx.getAttribute("x")} ${tx.getAttribute("y")})`));
    svg = svgRoot;
    App.$("pr-note").innerHTML = `${m.note} Bands, curve and bubbles in the windows are drawn schematically. After the Deutsche Meteorologische Gesellschaft: <a href="https://www.dmg-ev.de/2023/03/22/eisbohrkern-was-verraet-ein-eisbohrkern-ueber-einen-gletscher/" target="_blank" rel="noopener">What an ice core reveals about a glacier</a> (2023).`;
  }

  function table() {
    const t = App.$("pr-table");
    const rows = (list) => `<dl class="rows">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;
    if (core.real) {
      t.innerHTML = rows([
        ["Location", core.where], ["Elevation", core.elev], ["Drilled", core.drilled],
        ["Core length", core.length + " m" + (core.toBedrock ? ", to bedrock" : "")],
        ["Time span in the ice", core.span], ["Institutes", core.institutes.replace(/ · /g, ", ")],
        ...core.facts
      ]) + `<p class="pr-src">Sources: ${core.sources.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join(", ")}</p>`;
    } else {
      t.innerHTML = rows([
        ["Drill site", core.name], ["Glacier", g.name],
        ["Area " + App.state.year, App.fmt(D.area(g, App.state.year)) + " km² (approx.)"],
        ["Status", "Placeholder, no measurement"]
      ]) + `<p class="footnote">There is no real drilling data for this point yet. Real Swiss ice cores:</p>
        <div class="pr-jumps">${D.realCores.map((c) => `<button class="pr-jump" data-core="${c.id}">${c.name}, ${c.drilled}</button>`).join("")}</div>`;
      t.querySelectorAll(".pr-jump").forEach((b) => b.addEventListener("click", () => {
        const c = D.realCores.find((x) => x.id === b.dataset.core);
        const host = D.glaciers.find((x) => MapView.coresFor(x).some((k) => k.id === c.id));
        if (host) App.openProbe(host.id, c.id);
      }));
    }
  }

  function photo() {
    // Foto des Gebiets (Berg-Cutout) mit Markierung der Bohrstelle
    // (Foto des Eiskerns entfernt)
  }

  function show(glacier, coreId) {
    g = glacier;
    core = MapView.coresFor(g).find((c) => c.id === coreId) || MapView.coresFor(g)[0];
    root.hidden = false;
    App.$("pr-badge").textContent = core.real ? "Real ice core" : "Placeholder";
    App.$("pr-badge").classList.toggle("real", !!core.real);
    photo(); table();
    requestAnimationFrame(drawCore);
  }
  function hide() { root.hidden = true; }

  function init() {
    root = App.$("probe"); svg = App.$("pr-svg");
    App.$("pr-toggle").addEventListener("click", () => {
      const open = App.$("pr-table-wrap").classList.toggle("open");
      App.$("pr-toggle").setAttribute("aria-pressed", open);
      App.$("pr-toggle").lastChild.textContent = open ? "Hide measured data" : "Show measured data";
    });
    new ResizeObserver(() => drawCore()).observe(App.$("pr-core"));
    App.onChange((s, what) => {
      if (what === "route") { if (s.mode === "probe") show(App.glacierById(s.glacier), s.core); else hide(); }
      else if (!root.hidden) { drawCore(); if (!core.real) table(); }
    });
  }
  return { init };
})();
