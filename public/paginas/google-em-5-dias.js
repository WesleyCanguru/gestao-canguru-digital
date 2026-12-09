(function () {
  var page = document.body.dataset.page;
  var market = document.body.dataset.market;
  var API = "https://wtzphiyybitcucwkfpgv.supabase.co/functions/v1/page-track";
  var KEY = "cg-page-visitor";
  var phone = document.body.dataset.whatsapp || "5511994075149";
  var whatsappMessage = document.body.dataset.whatsappMessage;
  var WA = "https://wa.me/" + phone;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function uid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function clean(s) { return String(s || "").replace(/\s+/g, " ").trim().slice(0, 80); }

  var params = new URLSearchParams(location.search);
  var noTrack = params.has("preview") || get("cg-notrack") === "1";
  var suggested = clean(params.get("n"));

  var me = null;
  try { me = JSON.parse(get(KEY) || "null"); } catch (e) { me = null; }
  var session = uid();
  var seconds = 0, active = !document.hidden, last = Date.now(), started = false;

  function send(payload) {
    if (noTrack || !me) return;
    payload.page = page; payload.visitor = me.id; payload.session = session; payload.name = me.name;
    try {
      fetch(API, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(payload), keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  function tick() { var now = Date.now(); if (active) seconds += (now - last) / 1000; last = now; }

  // Linha de prazo: some sozinha depois da data em data-until (fim do dia, horário de Lisboa aproximado).
  Array.prototype.forEach.call(document.querySelectorAll("[data-until]"), function (el) {
    var end = new Date(el.getAttribute("data-until") + "T23:59:59Z");
    if (isNaN(end.getTime()) || Date.now() > end.getTime()) el.remove();
  });

  // Casos: o bloco só aparece quando houver pelo menos um caso publicado.
  var cases = document.getElementById("casos");
  if (cases && cases.querySelector(".case-item")) {
    cases.hidden = false;
    var track = document.getElementById("cases-track");
    function step(dir) {
      var card = track.querySelector(".case-item");
      var gap = parseFloat(getComputedStyle(track).columnGap) || 12;
      track.scrollBy({ left: dir * (card.getBoundingClientRect().width + gap), behavior: "smooth" });
    }
    var prev = document.getElementById("cases-prev"), next = document.getElementById("cases-next");
    if (track && prev && next) {
      prev.addEventListener("click", function () { step(-1); });
      next.addEventListener("click", function () { step(1); });
    }
  }

  function start() {
    if (started) return; started = true;
    document.body.classList.remove("locked");
    document.getElementById("gate").hidden = true;
    var first = me.name.split(/\s+/).slice(0, 2).join(" ");
    document.getElementById("hello").textContent = noTrack ? "Prévia (sem rastreio)" : "Olá, " + first + ".";
    var intro = noTrack ? "Olá, Wesley." : "Olá, Wesley. Aqui é " + me.name + ".";
    var message = whatsappMessage || "Vi a página da campanha no ar dia 12 " + market + " e quero fechar. Meu serviço é: ";
    var href = WA + "?text=" + encodeURIComponent(intro + " " + message);
    Array.prototype.forEach.call(document.querySelectorAll(".js-wa"), function (a) {
      a.href = href;
      a.addEventListener("click", function () { send({ event: "whatsapp_click" }); });
    });
    var site = document.getElementById("site-link");
    if (site) site.addEventListener("click", function () { send({ event: "site_click" }); });

    if (noTrack) return;
    send({ event: "open" });
    document.addEventListener("visibilitychange", function () {
      tick(); active = !document.hidden;
      if (document.hidden) send({ event: "read_time", seconds: Math.round(seconds), final: true });
    });
    window.addEventListener("pagehide", function () { tick(); send({ event: "read_time", seconds: Math.round(seconds), final: true }); });
    setInterval(function () { tick(); if (active) send({ event: "read_time", seconds: Math.round(seconds) }); }, 15000);
  }

  if (noTrack && !me) me = { id: "preview-" + uid().slice(0, 8), name: "Prévia" };
  if (me && me.id && me.name) { start(); return; }

  var gate = document.getElementById("gate");
  gate.hidden = false;
  var input = document.getElementById("gate-name");
  // ?n=Nome vem do link da prospecção: o nome já aparece preenchido e a pessoa só confirma.
  if (suggested.length >= 2) input.value = suggested;
  setTimeout(function () { input.focus(); if (input.value) input.select(); }, 50);
  document.getElementById("gate-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = clean(input.value);
    if (name.length < 2) { document.getElementById("gate-err").textContent = "Escreva seu nome para ver a página."; return; }
    me = { id: uid(), name: name };
    set(KEY, JSON.stringify(me));
    last = Date.now(); seconds = 0; active = !document.hidden;
    start();
  });
})();
