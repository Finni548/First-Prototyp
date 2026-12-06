/* =========================================================================
   Zeitleiste rechts – nur Jahreszahlen, 2026 oben
   - gewähltes Jahr: dunkel und fett · 2026 (heute) immer blau
   - Klick auf eine Zahl, Ziehen, Mausrad, Pfeiltasten → Jahr wählen (stoppt Auto-Play)
   - ▶ spielt die Jahre ab; im Cube-Modus läuft es von selbst (Schleife)
   ========================================================================= */
window.Timeline = (function () {
  const D = GLACIER_DATA;
  let track, list, playBtn, big;
  let timer = null, loop = false;

  function build() {
    list.innerHTML = "";
    for (let y = D.LAST; y >= D.FIRST; y--) {
      const b = document.createElement("button");
      b.className = "tl-year" + (y === D.LAST ? " is-now" : "") + (y % 5 === 0 || y === D.LAST ? " major" : "") + (y % 10 === 0 || y === D.LAST ? " dec" : "");
      b.textContent = y; b.dataset.year = y; b.tabIndex = -1;
      b.addEventListener("click", () => { stop(); App.setYear(y); });
      list.appendChild(b);
    }
  }

  function mark() {
    const y = App.state.year;
    const m = App.state.mode;
    const pins = m === "cube" && window.CubeView ? CubeView.pinnedYears() : m === "glacier" && window.GlacierView ? GlacierView.picks() : [];
    list.querySelectorAll(".tl-year").forEach((b) => { b.classList.toggle("is-sel", +b.dataset.year === y); b.classList.toggle("is-pin", pins.includes(+b.dataset.year)); });
    big.textContent = "Year";          // Überschrift der Timeline (das gewählte Jahr ist in der Liste blau)
    track.setAttribute("aria-valuenow", y);
  }

  // Ziehen über die Liste
  // Jahr an der Mausposition: die Lupe hält immer genau dieses Jahr unter der Maus,
  // deshalb hängt die Auswahl nicht davon ab, wie weit die Animation gerade ist
  function yearAt(clientY) {
    const r = list.getBoundingClientRect(), first = list.querySelector(".tl-year");
    const h = first ? first.offsetHeight : 0, span = Math.max(1, r.height - h);
    const t = Math.max(0, Math.min(1, (clientY - r.top - h / 2) / span));
    return Math.round(D.LAST - t * (D.LAST - D.FIRST));
  }

  function play(opts = {}) {
    stop();
    loop = !!opts.loop;
    if (App.state.year >= D.LAST || opts.fromStart) App.setYear(D.FIRST);
    playBtn.classList.add("is-playing"); playBtn.setAttribute("aria-label", "Pause");
    let hold = 0;
    timer = setInterval(() => {
      if (App.state.year >= D.LAST) {
        if (!loop) return stop();
        if (++hold < 8) return;
        hold = 0; App.setYear(D.FIRST); return;
      }
      App.setYear(App.state.year + 1);
    }, 260);
  }
  function stop() {
    clearInterval(timer); timer = null;
    playBtn.classList.remove("is-playing"); playBtn.setAttribute("aria-label", "Play");
  }
  const isPlaying = () => !!timer;

  function init() {
    track = App.$("tl-track"); list = App.$("tl-list"); big = App.$("tl-big"); playBtn = App.$("play-btn");
    build();
    let dragging = false, downY = 0, downYear = null;
    list.addEventListener("pointerdown", (e) => { dragging = true; downY = e.clientY; downYear = yearAt(e.clientY); stop(); list.setPointerCapture(e.pointerId); App.setYear(downYear); });
    list.addEventListener("pointermove", (e) => { if (dragging) App.setYear(yearAt(e.clientY)); });
    list.addEventListener("pointerup", (e) => {
      dragging = false; list.releasePointerCapture(e.pointerId);
      // Cube: ein Klick (ohne Ziehen) wählt ein weiteres Jahr dazu bzw. wieder ab
      if (Math.abs(e.clientY - downY) < 4) {
        if (App.state.mode === "cube") CubeView.togglePin(downYear);
        else if (App.state.mode === "glacier") GlacierView.togglePick(downYear);
      }
    });
    // im Ruhezustand nur Jahrzehnte; beim Scrollen / Ziehen kurz alle Jahre zeigen
    const tl = track.closest(".timeline");
    let showT = null;
    const showAll = () => { tl.classList.add("show-all"); clearTimeout(showT); showT = setTimeout(() => tl.classList.remove("show-all"), 1400); };
    // Ziehharmonika: in Ruhe liegen die Jahre gleichmässig eng beieinander,
    // rund um die Maus gehen sie weich auseinander (Fisheye), der Rest rückt zusammen.
    // Alles wird pro Frame sanft nachgezogen (lerp), damit es ruhig fürs Auge bleibt.
    const items = () => list.querySelectorAll(".tl-year");
    const st = new Map();            // pro Jahr: aktuelle y, Grösse, Versatz, Deckkraft
    let mY = null, focus = null, amt = 0, raf = 0, hoverOn = true, hotYear = null;
    const SIG = 30;                  // Radius der Vergrösserung (px)
    const lerp = (a, b, k) => a + (b - a) * k;
    let last = 0;
    const frame = (now) => {
      raf = 0;
      const dt = last ? Math.min(250, now - last) : 16; last = now;
      const K = (k) => 1 - Math.pow(1 - k, dt / 16.7);   // k ist pro 60-fps-Bild gemeint
      const bs = items(), n = bs.length; if (!n) return;
      const H = list.clientHeight, h = bs[0].offsetHeight || 12, span = Math.max(1, H - h);
      const pitch = span / (n - 1);
      const scrolling = tl.classList.contains("show-all");   // gerade gescrollt / gezogen: nur das gewählte Jahr zeigen
      const inside = mY != null && mY >= -12 && mY <= H + 12 && !scrolling && hoverOn;
      amt = lerp(amt, inside || dragging ? 1 : 0, K(.14));
      // Mittelpunkt sitzt sofort an der Maus: die Zahl, auf die man zielt, bleibt stehen, nur die Nachbarn weichen weich aus
      if (inside) focus = Math.max(0, Math.min(span, mY - h / 2));
      const F = focus == null ? span / 2 : focus;
      hotYear = inside && amt > 0.3 ? +bs[Math.max(0, Math.min(n - 1, Math.round(F / pitch)))].dataset.year : null;
      let moving = Math.abs(amt - (inside || dragging ? 1 : 0)) > .002;
      bs.forEach((b, i) => {
        const x = i * pitch;
        // örtliche Lupe: nur Zahlen nahe der Maus rücken auseinander, weiter weg und an den Rändern bleibt alles gleichmässig
        const Wl = 34, edge = Math.min(1, F / (Wl * 1.6), (span - F) / (Wl * 1.6));
        const A = 40 * amt * Math.max(0.35, edge);
        const u = (x - F) / Wl, e2 = Math.exp(-u * u / 2);
        const y = Math.max(0, Math.min(span, x + A * u * e2));
        const g1 = 1 + (A / Wl) * (1 - u * u) * e2;            // örtlicher Abstand (relativ)
        const q = (y - F) / SIG, f = amt * Math.exp(-q * q);
        const sel = b.classList.contains("is-sel") || b.classList.contains("is-pin");
        const dec = b.classList.contains("dec");
        const gap = pitch * g1;
        const hot = !scrolling && hoverOn && f > 0.6;       // die Zahl direkt unter der Maus
        const yv = +b.dataset.year;
        const near = (yy) => yy != null && yy !== yv && Math.abs(yy - yv) <= 2;
        // Jahrzehnt-Zahl direkt neben der gewählten / gezeigten Zahl kurz ausblenden (keine Überlappung)
        const oT = sel || hot ? 1 : dec ? (near(App.state.year) || near(hotYear) ? 0 : 1) : 0;
        const tg = { y, s: 1 + f * .5 + (sel ? .18 : 0), x: -f * 12 - (sel ? 6 : 0), o: oT };
        let c = st.get(b);
        if (!c) { c = { ...tg }; st.set(b, c); }
        c.y = lerp(c.y, tg.y, K(.32)); c.s = lerp(c.s, tg.s, K(.22)); c.x = lerp(c.x, tg.x, K(.22)); c.o = lerp(c.o, tg.o, K(.18));
        if (Math.abs(c.y - tg.y) > .2 || Math.abs(c.s - tg.s) > .002 || Math.abs(c.o - tg.o) > .01 || Math.abs(c.x - tg.x) > .1) moving = true;
        b.style.transform = `translate(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px) scale(${c.s.toFixed(3)})`;
        b.style.setProperty("--o", c.o.toFixed(3));
        b.style.pointerEvents = c.o < .3 ? "none" : "";
        b.classList.toggle("f-hot", hot);
      });
      if (moving) ask(); else last = 0;
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(frame); };
    tl.addEventListener("pointermove", (e) => { const y = e.clientY - list.getBoundingClientRect().top; if (mY == null || Math.abs(y - mY) > 2) hoverOn = true; mY = y; ask(); });
    tl.addEventListener("pointerleave", () => { mY = null; ask(); });
    window.addEventListener("resize", ask);
    App.onChange(ask);
    new MutationObserver(ask).observe(tl, { attributes: true, attributeFilter: ["class"] });
    ask();
    list.addEventListener("pointerdown", showAll);
    list.addEventListener("pointermove", () => { if (dragging) showAll(); });
    // Scrollen irgendwo auf der Timeline-Leiste wechselt das Jahr: runter = früher, hoch = später.
    // Kleine Trackpad-Schritte werden gesammelt (ca. 1 Jahr pro 40 px), damit es ruhig läuft.
    let wAcc = 0, wT = 0, wY = null;
    tl.addEventListener("wheel", (e) => {
      e.preventDefault(); e.stopPropagation(); stop(); showAll(); hoverOn = false;
      const now = performance.now();
      if (now - wT > 300) wAcc = 0;
      wT = now;
      // neu ansetzen nur, wenn die Maus seit dem letzten Scrollen bewegt wurde
      const fresh = wY == null || Math.abs(e.clientY - wY) > 3;
      wY = e.clientY;
      if (fresh) {
        wAcc = 0;
        // neue Scroll-Bewegung über der Liste: zuerst auf das Jahr unter der Maus springen
        const r = list.getBoundingClientRect();
        if (e.clientY >= r.top && e.clientY <= r.bottom) { const y0 = yearAt(e.clientY); if (y0 !== App.state.year) { App.setYear(y0); return; } }
      }
      const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
      // Mausrad: ein Raster = ein Jahr · Trackpad: kleine Schritte sammeln (ca. 1 Jahr pro 40 px)
      let steps;
      if (Math.abs(dy) >= 50 && !e.wheelDeltaX && Number.isInteger(e.deltaY)) { steps = Math.sign(dy); wAcc = 0; }
      else { wAcc += dy; steps = Math.trunc(wAcc / 40); }
      if (steps) { wAcc -= steps * 40; App.setYear(Math.max(GLACIER_DATA.FIRST, Math.min(GLACIER_DATA.LAST, App.state.year - steps))); }
    }, { passive: false });
    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT") return;
      const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); stop(); App.setYear(App.state.year + k); }
      if (e.key === " " && e.target === document.body) { e.preventDefault(); isPlaying() ? stop() : play({ loop: true }); }
    });
    playBtn.addEventListener("click", () => (isPlaying() ? stop() : play({ loop: App.state.mode === "cube" })));
    App.onChange(mark);
    mark();
  }

  return { init, play, stop, isPlaying, draw: () => {} };
})();
