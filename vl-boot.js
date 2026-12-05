/* Vice Ledger boot: applies a picked theme (defaulting to dark terminal) and the 18+ gate before first paint. Device-only, no tracking. */ /* v11: pages marked data-nogate (privacy, guide) never show the 18+ gate */
(function () {
  var d = document.documentElement;
  try {
    var t = localStorage.getItem("vice_ledger_theme_v2");
    if (t === "auto" || t === "dark" || t === "light" || t === "bigman") d.setAttribute("data-theme", t);
    else d.setAttribute("data-theme", "dark");
    if (!d.hasAttribute("data-nogate") && localStorage.getItem("vice_ledger_age_v1") !== "18plus") d.classList.add("vl-gate");
    if (localStorage.getItem("vice_ledger_theme_hint_v1") === "1") d.classList.add("vl-hint-hid");
  } catch (e) {
    if (!d.hasAttribute("data-nogate")) d.classList.add("vl-gate");
    d.setAttribute("data-theme", "dark");
  }
})();