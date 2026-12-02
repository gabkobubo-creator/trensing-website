/* Trensing shared script.
   Each page may define, BEFORE loading this file:
     window.PAGE_EN    = { key: "English text", ... }   // English for that page's data-i18n keys
     window.PAGE_META  = { sk:{title,desc}, en:{title,desc} }
   Slovak text always lives in the HTML itself. */
(function () {
  /* ---------- Settings: change these before launch ---------- */
  var FORM_ENDPOINT = "https://formspree.io/f/YOUR_FORM_ID"; // free form at https://formspree.io
  var PHONE = "+421 900 000 000";
  var GA_ID = ""; // Google Analytics measurement ID, e.g. "G-XXXXXXXXXX". Loaded only after the visitor accepts cookies. Leave empty to disable.
  /* NOTE: the photo upload field in the quote form (input name="fotky") only works on a PAID Formspree plan.
     On the free plan, remove the whole #f-photos field block from the form in index.html, otherwise submissions with photos are rejected. */
  window.TRENSING = { FORM_ENDPOINT: FORM_ENDPOINT, PHONE: PHONE };

  /* ---------- Injected UI: mobile action bar + cookie banner (must exist BEFORE the i18n engine collects nodes) ---------- */
  var CK = "trensing-consent";
  function ckGet() { try { return localStorage.getItem(CK); } catch (e) { return null; } }
  function ckSet(v) { try { localStorage.setItem(CK, v); } catch (e) {} }
  function loadGA() {
    if (!GA_ID || window.__gaLoaded) return;
    window.__gaLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag("js", new Date());
    window.gtag("config", GA_ID, { anonymize_ip: true });
    var g = document.createElement("script");
    g.async = true; g.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(GA_ID);
    document.head.appendChild(g);
  }

  var bar = document.createElement("nav");
  bar.className = "mbar";
  bar.setAttribute("aria-label", "Rýchle akcie");
  bar.setAttribute("data-i18n-aria", "mb.aria");
  bar.innerHTML =
    '<a href="tel:+421900000000"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 2.5l-2 .5c-.6 3.6 3.9 8.6 7.5 8.5l.5-2-2.4-1.2-1 1C6.9 8.6 6.2 7.8 5.7 6.6l1-1L5.5 2.5z"/></svg><span data-i18n="mb.call">Zavolať</span></a>' +
    '<a href="https://wa.me/421900000000" target="_blank" rel="noopener"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 14l1-3.2A6 6 0 1 1 5.2 13z"/><path d="M6 5.5c0 2.2 2.3 4.5 4.5 4.5l.8-1.2-1.6-.9-.6.6C8.2 8.3 7.7 7.8 7.4 7l.6-.6-.9-1.6z"/></svg><span data-i18n="mb.wa">WhatsApp</span></a>' +
    '<a class="mbar-primary" href="' + (document.getElementById("kontakt") ? "#kontakt" : "index.html#kontakt") + '"><span data-i18n="mb.quote">Cenová ponuka</span></a>';
  document.body.appendChild(bar);

  var ckChoice = ckGet();
  if (ckChoice === "yes") loadGA();
  if (!ckChoice) {
    var ck = document.createElement("div");
    ck.className = "cookie";
    ck.setAttribute("role", "dialog");
    ck.setAttribute("aria-label", "Cookies");
    ck.setAttribute("data-i18n-aria", "ck.aria");
    ck.innerHTML =
      '<p><span data-i18n="ck.t">Používame analytické cookies, aby sme vedeli web zlepšovať. Nastavia sa len s vaším súhlasom.</span> <a href="ochrana-osobnych-udajov.html" data-i18n="ck.more">Viac informácií</a></p>' +
      '<div class="cookie-btns"><button type="button" class="btn btn-primary" data-ck="yes" data-i18n="ck.yes">Prijať</button><button type="button" class="btn btn-ghost" data-ck="no" data-i18n="ck.no">Odmietnuť</button></div>';
    document.body.appendChild(ck);
    ck.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-ck]");
      if (!b) return;
      var v = b.getAttribute("data-ck");
      ckSet(v);
      if (v === "yes") loadGA();
      ck.remove();
    });
  }

  /* ---------- English shared by every page (header, footer, form, CTA) ---------- */
  var SHARED_EN = {
    "nav.services": "Services", "nav.process": "Process", "nav.work": "Projects", "nav.contact": "Contact", "nav.cta": "Get a quote", "nav.visit": "Free site visit",
    "kit": "Equipment",
    "cta.h": "Got a building to take down or ground to dig? <span class=\"acc\">Let's take a look.</span>",
    "cta.p": "The site visit and quote are free, with no obligation.",
    "cta.btn": "Send an enquiry",
    "ct.eyebrow": "Contact", "ct.title": "Tell us what needs doing.",
    "ct.lead": "We reply within one working day and arrange a site visit.",
    "ct.addr": "Office", "ct.hours": "Hours", "ct.hoursv": "Mon – Fri, 7:00 – 17:00", "ct.area": "Service area", "ct.areav": "Your region and surroundings",
    "f.title": "Request a quote",
    "f.name": "Full name *", "f.phone": "Phone *", "f.type": "Type of work *",
    "f.opt0": "Choose…", "f.opt1": "Demolition", "f.opt2": "Excavation & earthworks", "f.opt3": "Construction", "f.opt4": "Several phases", "f.opt5": "Other",
    "f.loc": "Site location", "f.locph": "e.g. town, district",
    "f.msg": "Describe the job", "f.msgph": "What needs demolishing, digging or building? Rough sizes, timing…",
    "f.consent": "I agree to my personal data being processed to prepare a quote. *",
    "f.note": "Fields marked * are required.", "f.submit": "Send enquiry",
    "ft.tag": "Demolition, earthworks and construction. One contractor from demolition to shell construction.",
    "ft.company": "Company", "ft.nav": "Navigation", "ft.rights": "All rights reserved.", "ft.made": "Demolish · Dig · Build",
    "ft.services": "Services", "ft.privacy": "Privacy policy",
    "ft.s1": "Demolition", "ft.s2": "Excavation & earthworks", "ft.s3": "Construction", "ft.town": "Demolition and earthworks – Town",
    "mb.aria": "Quick actions", "mb.call": "Call", "mb.wa": "WhatsApp", "mb.quote": "Get a quote",
    "ck.aria": "Cookie consent", "ck.t": "We use analytics cookies to improve the site. They are set only with your consent.", "ck.more": "More information", "ck.yes": "Accept", "ck.no": "Decline",
    "f.photos": "Photos (optional)", "f.dropt": "Drop photos here or click to choose", "f.dropmax": "Up to 5 photos",
    "f.photohint": "Photos of the building or plot help us estimate the price before the visit."
  };

  var MSG = {
    sk: {
      sending: "Odosielame…",
      ok: "Ďakujeme. Dopyt sme prijali a ozveme sa do jedného pracovného dňa.",
      err: "Odoslanie sa nepodarilo. Skúste to znova alebo nám zavolajte na " + PHONE + ".",
      invalid: "Vyplňte prosím povinné polia označené *.",
      demo: "Formulár ešte nie je pripojený (chýba adresa Formspree). Údaje sa nikam neodoslali.",
      subject: "Nový dopyt z webu Trensing",
      rm: "Odstrániť fotku", max: "Najviac 5 fotiek."
    },
    en: {
      sending: "Sending…",
      ok: "Thank you. We've received your enquiry and will reply within one working day.",
      err: "Sending failed. Please try again or call us on " + PHONE + ".",
      invalid: "Please fill in the required fields marked *.",
      demo: "The form isn't connected yet (Formspree address missing). Nothing was sent.",
      subject: "New enquiry from the Trensing website",
      rm: "Remove photo", max: "Up to 5 photos only."
    }
  };
  window.TRENSING.MSG = MSG;

  var EN = Object.assign({}, SHARED_EN, window.PAGE_EN || {});
  var META = window.PAGE_META || null;

  /* ---------- Language switch ---------- */
  var root = document.documentElement;
  var textNodes = document.querySelectorAll("[data-i18n]");
  var phNodes = document.querySelectorAll("[data-i18n-ph]");
  var ariaNodes = document.querySelectorAll("[data-i18n-aria]");
  var altNodes = document.querySelectorAll("[data-i18n-alt]");
  var SK = {}, SKPH = {}, SKARIA = {}, SKALT = {};
  textNodes.forEach(function (n) { SK[n.getAttribute("data-i18n")] = n.innerHTML; });
  phNodes.forEach(function (n) { SKPH[n.getAttribute("data-i18n-ph")] = n.getAttribute("placeholder"); });
  ariaNodes.forEach(function (n) { SKARIA[n.getAttribute("data-i18n-aria")] = n.getAttribute("aria-label"); });
  altNodes.forEach(function (n) { SKALT[n.getAttribute("data-i18n-alt")] = n.getAttribute("alt"); });

  var current = "sk";
  var listeners = [];
  window.TRENSING.onLang = function (fn) { listeners.push(fn); fn(current); };
  window.TRENSING.lang = function () { return current; };

  function setLang(lang) {
    current = lang === "en" ? "en" : "sk";
    var dict = current === "en" ? EN : SK;
    textNodes.forEach(function (n) {
      var k = n.getAttribute("data-i18n");
      if (dict[k] != null) n.innerHTML = dict[k];
    });
    phNodes.forEach(function (n) {
      var k = n.getAttribute("data-i18n-ph");
      var v = current === "en" ? EN[k] : SKPH[k];
      if (v != null) n.setAttribute("placeholder", v);
    });
    ariaNodes.forEach(function (n) {
      var k = n.getAttribute("data-i18n-aria");
      var v = current === "en" ? EN[k] : SKARIA[k];
      if (v != null) n.setAttribute("aria-label", v);
    });
    altNodes.forEach(function (n) {
      var k = n.getAttribute("data-i18n-alt");
      var v = current === "en" ? EN[k] : SKALT[k];
      if (v != null) n.setAttribute("alt", v);
    });
    root.lang = current;
    if (META && META[current]) {
      document.title = META[current].title;
      var md = document.querySelector('meta[name="description"]');
      if (md) md.setAttribute("content", META[current].desc);
    }
    var subj = document.querySelector('input[name="_subject"]');
    if (subj) subj.value = MSG[current].subject;
    document.querySelectorAll(".lang button").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === current));
    });
    try { localStorage.setItem("trensing-lang", current); } catch (e) {}
    listeners.forEach(function (fn) { fn(current); });
  }
  document.querySelectorAll(".lang button").forEach(function (b) {
    b.addEventListener("click", function () { setLang(b.getAttribute("data-lang")); });
  });
  var saved = null;
  try { saved = localStorage.getItem("trensing-lang"); } catch (e) {}
  setLang(saved || "sk");

  /* ---------- Header: glass background once the page scrolls ---------- */
  var header = document.querySelector(".site-header");
  if (header) {
    var onScroll = function () { header.classList.toggle("scrolled", window.scrollY > 8); };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  /* ---------- Mobile menu ---------- */
  var burger = document.getElementById("burger");
  function closeMenu() { if (header) header.classList.remove("open"); if (burger) burger.setAttribute("aria-expanded", "false"); document.body.classList.remove("menu-open"); }
  if (burger && header) {
    burger.addEventListener("click", function () {
      var open = header.classList.toggle("open");
      burger.setAttribute("aria-expanded", String(open));
      document.body.classList.toggle("menu-open", open);
    });
  }
  document.querySelectorAll("#menu a").forEach(function (a) { a.addEventListener("click", closeMenu); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeMenu(); });

  /* ---------- Service links pre-select the type of work ---------- */
  var typeSelect = document.getElementById("f-type");
  if (typeSelect) {
    document.querySelectorAll("[data-service]").forEach(function (a) {
      a.addEventListener("click", function () { typeSelect.value = a.getAttribute("data-service"); });
    });
  }

  /* ---------- Project filter ---------- */
  var fbtns = document.querySelectorAll(".filters button[data-filter]");
  fbtns.forEach(function (b) {
    b.addEventListener("click", function () {
      var f = b.getAttribute("data-filter");
      fbtns.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      document.querySelectorAll(".project[data-type]").forEach(function (p) {
        p.hidden = !(f === "all" || p.getAttribute("data-type") === f);
      });
    });
  });

  /* ---------- Before / after slider ---------- */
  var baRange = document.getElementById("ba-range");
  var baBox = document.getElementById("ba");
  if (baRange && baBox) {
    var baSet = function () { baBox.style.setProperty("--pos", baRange.value + "%"); };
    baRange.addEventListener("input", baSet);
    baSet();
  }

  /* ---------- Quote form (Formspree) ---------- */
  var form = document.getElementById("quote-form");
  if (form) {
    var status = document.getElementById("f-status");
    var submit = document.getElementById("f-submit");
    var say = function (kind, text) { status.className = "status " + kind; status.textContent = text; };

    /* ---------- Photo upload: drop zone, thumbnails, max 5, remove buttons ---------- */
    var pInput = document.getElementById("f-photos");
    var pDrop = document.getElementById("drop");
    var pList = document.getElementById("thumbs");
    var pDT = null;
    try { pDT = new DataTransfer(); } catch (e) { pDT = null; }
    if (pInput && pDrop && pList && pDT) {
      var MAXP = 5, urls = [];
      var render = function () {
        urls.forEach(function (u) { URL.revokeObjectURL(u); });
        urls = []; pList.innerHTML = "";
        Array.prototype.forEach.call(pDT.files, function (f, i) {
          var u = URL.createObjectURL(f); urls.push(u);
          var li = document.createElement("li");
          var img = document.createElement("img"); img.src = u; img.alt = "";
          var nm = document.createElement("span"); nm.className = "nm"; nm.textContent = f.name; nm.title = f.name;
          var rm = document.createElement("button"); rm.type = "button"; rm.setAttribute("aria-label", MSG[current].rm + ": " + f.name);
          rm.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>';
          rm.addEventListener("click", function () {
            var keep = new DataTransfer();
            Array.prototype.forEach.call(pDT.files, function (g, j) { if (j !== i) keep.items.add(g); });
            pDT = keep; pInput.files = pDT.files; render();
          });
          li.appendChild(img); li.appendChild(nm); li.appendChild(rm); pList.appendChild(li);
        });
      };
      var addFiles = function (list) {
        var over = false;
        Array.prototype.forEach.call(list, function (f) {
          if (!/^image\//.test(f.type)) return;
          var dup = Array.prototype.some.call(pDT.files, function (g) { return g.name === f.name && g.size === f.size && g.lastModified === f.lastModified; });
          if (dup) return;
          if (pDT.files.length >= MAXP) { over = true; return; }
          pDT.items.add(f);
        });
        pInput.files = pDT.files; render();
        if (over) say("err", MSG[current].max); else if (status.classList.contains("err") && status.textContent === MSG[current].max) say("info", "");
      };
      pInput.addEventListener("change", function () { addFiles(Array.prototype.slice.call(pInput.files)); });
      ["dragenter", "dragover"].forEach(function (ev) {
        pDrop.addEventListener(ev, function (e) { e.preventDefault(); pDrop.classList.add("over"); });
      });
      ["dragleave", "drop"].forEach(function (ev) {
        pDrop.addEventListener(ev, function (e) { e.preventDefault(); pDrop.classList.remove("over"); });
      });
      pDrop.addEventListener("drop", function (e) { if (e.dataTransfer) addFiles(Array.prototype.slice.call(e.dataTransfer.files)); });
      form.addEventListener("trensing:sent", function () { pDT = new DataTransfer(); pInput.files = pDT.files; render(); });
    }
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var m = MSG[current];
      if (!form.checkValidity()) { form.reportValidity(); say("err", m.invalid); return; }
      if (FORM_ENDPOINT.indexOf("YOUR_FORM_ID") !== -1) { say("info", m.demo); return; }
      say("info", m.sending);
      submit.disabled = true;
      fetch(FORM_ENDPOINT, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          form.reset();
          form.dispatchEvent(new Event("trensing:sent"));
          say("ok", m.ok);
        })
        .catch(function () { say("err", m.err); })
        .then(function () { submit.disabled = false; });
    });
  }

  var y = document.getElementById("year");
  if (y) y.textContent = String(new Date().getFullYear());
})();
