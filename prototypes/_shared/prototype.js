// Variant switcher (?variant=, arrow keys), state bar and breakpoint readout.
(function () {
  const sections = [...document.querySelectorAll("section[data-variant]")];
  const keys = sections.map((s) => s.dataset.variant);
  let current = new URLSearchParams(location.search).get("variant") || keys[0];
  function show(k) {
    current = keys.includes(k) ? k : keys[0];
    sections.forEach((s) => s.classList.toggle("active", s.dataset.variant === current));
    history.replaceState(null, "", "?variant=" + current);
    renderPill();
    if (window.lucide) lucide.createIcons();
  }
  function bp() {
    const w = innerWidth;
    return w >= 1536 ? "2xl" : w >= 1280 ? "xl" : w >= 1024 ? "lg" : w >= 768 ? "md" : w >= 640 ? "sm" : "base";
  }
  function renderPill() {
    const s = sections.find((x) => x.dataset.variant === current);
    pill.textContent = `variant ${current}: ${s?.dataset.name ?? ""} · ← → to switch · ${innerWidth}px ${bp()}`;
  }
  const pill = document.createElement("div");
  pill.id = "proto-pill";
  document.body.appendChild(pill);
  addEventListener("resize", renderPill);
  addEventListener("keydown", (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
    const i = keys.indexOf(current);
    if (e.key === "ArrowRight") show(keys[(i + 1) % keys.length]);
    if (e.key === "ArrowLeft") show(keys[(i - 1 + keys.length) % keys.length]);
  });
  // State bar: every [data-state] control flips a data-* attribute on <body>.
  document.querySelectorAll("#proto-state [data-state]").forEach((el) => {
    const apply = () => {
      const v = el.type === "checkbox" ? (el.checked ? "1" : "") : el.value;
      if (v) document.body.dataset[el.dataset.state] = v; else delete document.body.dataset[el.dataset.state];
      document.documentElement.classList.toggle("dark", document.body.dataset.dark === "1");
      document.dispatchEvent(new CustomEvent("proto:state"));
    };
    el.addEventListener("change", apply);
    apply();
  });
  show(current);
})();
