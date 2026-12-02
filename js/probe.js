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
  const EVENTS = [[2021, "Saharan dust, February"], [2010, "Ash, Eyjafjallajökull"], [1991, "Ash, Pinatubo"], [1986, "Fallout, Chernobyl"], [1963, "Fallout, nuclear tests peak"], [1956, "Fallout, first nuclear tests"]];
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
    const box = App.$("pr-core").getBoundingClientRect();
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
    const cx = W * 0.34, rw = Math.min(62, W * 0.2), ry = rw * 0.3;
    const y0 = 56, y1 = H - 50;
    svg = el("g", { transform: `rotate(${ANG} ${cx} ${(y0 + y1) / 2})` }, svgRoot);
    const Y = (d) => y0 + (y1 - y0) * d / m.length;

    // Tiefen-Achse
    const ax = el("g", { class: "pr-axis" }, svg);
    const step = m.length > 100 ? 25 : m.length > 40 ? 10 : 5;
    for (let d = 0; d <= m.length; d += step) {
      el("line", { x1: cx - rw - 26, x2: cx - rw - 18, y1: Y(d), y2: Y(d) }, ax);
      el("text", { x: cx - rw - 30, y: Y(d) + 3.5, "text-anchor": "end" }, ax).textContent = d + " m";
    }
    el("line", { x1: cx - rw - 18, x2: cx - rw - 18, y1: y0, y2: y1 }, ax);

    // Fels unter dem Kern
    if (core.real ? core.toBedrock : true) el("rect", { x: cx - rw - 10, y: y1 + ry, width: rw * 2 + 20, height: 30, fill: "url(#pr-rock)" }, svg);

    // Körper
    el("path", { class: "pr-body", d: `M${cx - rw},${y0} L${cx - rw},${y1} A${rw},${ry} 0 0 0 ${cx + rw},${y1} L${cx + rw},${y0}`, fill: "url(#pr-body)" }, svg);
    el("ellipse", { class: "pr-bottom", cx, cy: y1, rx: rw, ry }, svg);
    const clip = el("clipPath", { id: "pr-clip" }, defs);
    el("path", { d: `M${cx - rw},${y0} L${cx - rw},${y1} A${rw},${ry} 0 0 0 ${cx + rw},${y1} L${cx + rw},${y0} A${rw},${ry} 0 0 0 ${cx - rw},${y0}` }, clip);
    const inner = el("g", { "clip-path": "url(#pr-clip)" }, svg);
    const yr0 = App.state.year, depthAt = (y) => (m.depthOf ? m.depthOf(y) : null);
    // weiche, unscharfe Schichten im Eis (immer sichtbar)
    const softG = el("g", { filter: "url(#pr-soft)" }, inner);
    for (let n = 0, d = 0; d < m.length; n++) {
      const h = (y1 - y0) * (0.02 + hash(n + 40) * 0.055);
      const yy = Y(d);
      el("rect", { x: cx - rw, y: yy, width: rw * 2, height: h * 0.55, fill: hash(n + 90) > 0.45 ? "#ffffff" : "#7f95e3", opacity: (0.12 + hash(n + 17) * 0.35).toFixed(2) }, softG);
      d += (h / (y1 - y0)) * m.length;
    }
    el("rect", { x: cx - rw, y: y0 - ry, width: rw * 2, height: y1 - y0 + 2 * ry, filter: "url(#pr-frost)", opacity: 0.8 }, inner);
    // Jahre im Kern (für Bänder, Isotope, Blasen): von der Oberfläche bis zur Tiefe, für die wir Jahre kennen
    const yrs = []; for (let y = m.topYear; y >= 1900; y--) { const d = depthAt(y); if (d == null || d > m.length) break; yrs.push([y, d]); }
    const lastD = yrs.length ? yrs[yrs.length - 1][1] : 0;

    if (lens === "layers") {
      // Jahresbänder: dunkel = Sommer, hell = Winter; tiefer verschwimmen sie
      for (let n = 0; n < yrs.length - 1; n++) {
        const [y, d] = yrs[n], dn = yrs[n + 1][1], t = Y(d), b = Y(dn), h = b - t;
        const s = 0.35 + hash(y) * 0.3, blur = Math.min(1, d / m.length * 1.6);
        el("rect", { x: cx - rw, y: t + h * (1 - s), width: rw * 2, height: h * s, fill: "#7f95e3", opacity: (0.32 - blur * 0.24).toFixed(2), filter: "url(#pr-soft)" }, inner);
      }
      // darunter: Schichten nicht mehr sichtbar, nur noch chemisch messbar
      if (lastD < m.length) el("rect", { x: cx - rw, y: Y(lastD), width: rw * 2, height: Y(m.length) - Y(lastD) + ry, fill: "url(#pr-fade)" }, inner);
      const fade = el("linearGradient", { id: "pr-fade", x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
      el("stop", { offset: 0, "stop-color": "#c8d3f4", "stop-opacity": 0.35 }, fade); el("stop", { offset: 1, "stop-color": "#c8d3f4", "stop-opacity": 0.08 }, fade);
    }
    if (lens === "bubbles") {
      const firn = Math.min(m.length * 0.25, 20);
      for (let n = 0; n < 260; n++) {
        const d = firn + hash(n + 3) * (m.length - firn), xx = cx - rw + 6 + hash(n + 11) * (rw * 2 - 12);
        const r = 1.1 + (1 - d / m.length) * 2.2 * hash(n + 7);
        el("circle", { cx: xx, cy: Y(d), r: r.toFixed(2), fill: "none", stroke: "#2e48cf", "stroke-opacity": 0.55, "stroke-width": 0.8 }, inner);
      }
      el("rect", { x: cx - rw, y: y0, width: rw * 2, height: Y(firn) - y0, fill: "#ffffff", opacity: 0.55 }, inner);
      el("line", { class: "pr-lead", x1: cx - rw, x2: cx + rw + 30, y1: Y(firn), y2: Y(firn) }, svg);
      el("text", { class: "pr-yl dim", x: cx + rw + 34, y: Y(firn) + 4 }, svg).textContent = `Firn, ${Math.round(firn)} m: air sealed below`;
    }
    if (lens === "isotopes") {
      // schematische ¹⁸O-Kurve neben dem Kern: wärmer = mehr ¹⁸O (nach rechts)
      const x0 = cx + rw + 175, xw = Math.max(50, Math.min(110, W - x0 - 20));
      el("line", { class: "pr-lead", x1: x0, x2: x0, y1: y0, y2: Y(lastD || m.length) }, svg);
      el("text", { class: "pr-yl dim", x: x0 - 6, y: y0 - 12 }, svg).textContent = "colder";
      el("text", { class: "pr-yl dim", x: x0 + xw - 24, y: y0 - 12 }, svg).textContent = "warmer";
      const pts = yrs.map(([y, d]) => {
        const v = 0.25 + (y - 1900) / 140 * 0.5 + (D.hotSummers[y] ? 0.18 : 0) + (hash(y + 5) - 0.5) * 0.22;
        return `${(x0 + Math.max(0, Math.min(1, v)) * xw).toFixed(1)},${Y(d).toFixed(1)}`;
      });
      if (pts.length > 1) el("polyline", { points: pts.join(" "), fill: "none", stroke: "#2e48cf", "stroke-width": 1.4 }, svg);
      el("text", { class: "pr-yl dim", x: x0, y: Y(lastD || m.length) + 18 }, svg).textContent = "δ¹⁸O, schematic";
      // Eis leicht nach Temperatur einfärben
      yrs.forEach(([y, d], n) => { if (n < yrs.length - 1 && D.hotSummers[y]) el("rect", { x: cx - rw, y: Y(d), width: rw * 2, height: Math.max(1.5, Y(yrs[n + 1][1]) - Y(d)), fill: "#2e48cf", opacity: 0.35 }, inner); });
    }
    if (lens === "events") {
      let lastLy = -1e9;
      EVENTS.forEach(([y, txt]) => {
        const d = depthAt(y); if (d == null || d > m.length || y > m.topYear) return;
        const cy = Y(d);
        el("rect", { x: cx - rw, y: cy - 1.5, width: rw * 2, height: 3, fill: txt.startsWith("Fallout") ? "#2a2f37" : txt.startsWith("Ash") ? "#5a5f68" : "#c9a36a", opacity: 0.85 }, inner);
        const ly = Math.max(cy, lastLy + 18); lastLy = ly;
        el("line", { class: "pr-lead on", x1: cx + rw, y1: cy, x2: cx + rw + 30, y2: ly }, svg);
        el("text", { class: "pr-yl", x: cx + rw + 34, y: ly + 4 }, svg).textContent = `${y}, ${txt}`;
      });
    }

    // Jahres-Ringe
    const yr = App.state.year;
    const ringYears = (lens === "events" ? [yr] : [...new Set([1970, 1985, 2000, 2015, yr])]).filter((y) => y <= m.topYear).sort((a, b) => b - a);
    const schematic = !core.real || !!core.schematicLayers;
    let lastLy = -1e9;
    ringYears.forEach((y) => {
      const d = m.depthOf ? m.depthOf(y) : null;
      if (d == null || d < 0 || d > m.length) return;
      const cy = Y(d), on = y === yr;
      el("ellipse", { class: "pr-ring" + (on ? " on" : "") + (schematic ? " schem" : ""), cx, cy, rx: rw, ry, fill: on ? "url(#pr-hatch)" : "none", filter: on ? "url(#pr-glow)" : null }, svg);
      const ly = Math.max(cy, lastLy + 18); lastLy = ly;
      el("line", { class: "pr-lead" + (on ? " on" : ""), x1: cx + rw, y1: cy, x2: cx + rw + 30, y2: ly }, svg);
      el("text", { class: "pr-yl" + (on ? " on" : ""), x: cx + rw + 34, y: ly + 4 }, svg).textContent = `${y}, ${Math.round(d)} m`;
    });
    // heller Rand (Glanz) und Oberfläche
    el("path", { d: `M${cx - rw},${y0} L${cx - rw},${y1}`, stroke: "#ffffff", "stroke-width": 2.2, opacity: 0.9 }, svg);
    el("path", { d: `M${cx + rw},${y0} L${cx + rw},${y1}`, stroke: "#ffffff", "stroke-width": 1.4, opacity: 0.7 }, svg);
    el("ellipse", { class: "pr-top", cx, cy: y0, rx: rw, ry }, svg);
    // Durchmesser oben
    const dy = y0 - ry - 16;
    el("line", { class: "pr-dim", x1: cx - rw, x2: cx + rw, y1: dy, y2: dy, "marker-start": "url(#pr-arr)", "marker-end": "url(#pr-arr)" }, svg);
    el("text", { class: "pr-yl dim", x: cx - 26, y: dy - 7 }, svg).textContent = "Ø 10–15 cm";
    el("text", { class: "pr-yl dim", x: cx + rw + 34, y: y0 - 12 }, svg).textContent = core.real ? `Surface, drilled ${m.topYear}` : `Surface ${m.topYear}`;
    el("text", { class: "pr-yl dim", x: cx + rw + 34, y: y1 + 4 }, svg).textContent = core.real ? (core.toBedrock ? `Bedrock, ${core.length} m` : `End of core, ${core.length} m`) : `Bedrock, approx. ${m.length} m`;
    App.$("pr-after").textContent = yr > m.topYear ? `${yr} is after the ${m.topYear} drilling and not in the core.` : "";
    // Texte wieder gerade stellen
    svg.querySelectorAll("text").forEach((t) => t.setAttribute("transform", `rotate(${-ANG} ${t.getAttribute("x")} ${t.getAttribute("y")})`));
    svg = svgRoot;
    const lensNote = { layers: "Bands drawn schematically.", isotopes: "Isotope curve is schematic; blue bands mark hot summers.", bubbles: "Bubbles drawn schematically.", events: "Typical marker layers in Alpine ice, placed at their year." }[lens];
    App.$("pr-note").textContent = m.note + " " + lensNote + " Polar ice cores reach more than 3 km, about 400,000 years; Alpine cores are much shorter.";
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
    App.$("pr-lens").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-lens]"); if (!b) return;
      lens = b.dataset.lens;
      App.$("pr-lens").querySelectorAll("button[data-lens]").forEach((x) => x.setAttribute("aria-selected", x === b));
      drawCore();
    });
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
