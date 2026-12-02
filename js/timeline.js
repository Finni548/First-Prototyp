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
    const pins = App.state.mode === "cube" && window.CubeView ? CubeView.pinnedYears() : [];
    list.querySelectorAll(".tl-year").forEach((b) => { b.classList.toggle("is-sel", +b.dataset.year === y); b.classList.toggle("is-pin", pins.includes(+b.dataset.year)); });
    big.textContent = y;
    big.classList.toggle("is-now", y === D.LAST);
    track.setAttribute("aria-valuenow", y);
  }

  // Ziehen über die Liste
  function yearAt(clientY) {
    const r = list.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (clientY - r.top) / r.height));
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
    let dragging = false, downY = 0;
    list.addEventListener("pointerdown", (e) => { dragging = true; downY = e.clientY; stop(); list.setPointerCapture(e.pointerId); App.setYear(yearAt(e.clientY)); });
    list.addEventListener("pointermove", (e) => { if (dragging) App.setYear(yearAt(e.clientY)); });
    list.addEventListener("pointerup", (e) => {
      dragging = false; list.releasePointerCapture(e.pointerId);
      // Cube: ein Klick (ohne Ziehen) wählt ein weiteres Jahr dazu bzw. wieder ab
      if (App.state.mode === "cube" && Math.abs(e.clientY - downY) < 4) CubeView.togglePin(yearAt(e.clientY));
    });
    // im Ruhezustand nur Jahrzehnte; beim Scrollen / Ziehen kurz alle Jahre zeigen
    const tl = track.closest(".timeline");
    let showT = null;
    const showAll = () => { tl.classList.add("show-all"); clearTimeout(showT); showT = setTimeout(() => tl.classList.remove("show-all"), 1400); };
    track.addEventListener("wheel", showAll, { passive: true });
    // Lupen-Effekt: Jahre nahe an der Maus werden grösser und rücken heraus (weich, per rAF)
    let mY = null, raf = 0;
    const items = () => list.querySelectorAll(".tl-year");
    const lens = () => {
      raf = 0;
      items().forEach((b) => {
        let f = 0;
        if (mY != null) { const r = b.getBoundingClientRect(), d = (r.top + r.height / 2 - mY) / 26; f = Math.exp(-d * d); }
        b.style.setProperty("--f", f.toFixed(3));
      });
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(lens); };
    tl.addEventListener("pointermove", (e) => { mY = e.clientY; ask(); });
    tl.addEventListener("pointerleave", () => { mY = null; ask(); });
    list.addEventListener("pointerdown", showAll);
    list.addEventListener("pointermove", () => { if (dragging) showAll(); });
    track.addEventListener("wheel", (e) => { e.preventDefault(); stop(); App.setYear(App.state.year - Math.sign(e.deltaY)); }, { passive: false });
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
