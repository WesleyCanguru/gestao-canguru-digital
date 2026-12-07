(function () {
  var page = document.body.dataset.page;
  var market = document.body.dataset.market;
  var API = "https://wtzphiyybitcucwkfpgv.supabase.co/functions/v1/page-track";
  var KEY = "cg-page-visitor";

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function uid() {
    try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
    return "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }

  var params = new URLSearchParams(location.search);
  var noTrack = params.has("preview") || get("cg-notrack") === "1";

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

  function start() {
    if (started) return; started = true;
    document.body.classList.remove("locked");
    document.getElementById("gate").hidden = true;
    var first = me.name.split(/\s+/).slice(0, 2).join(" ");
    document.getElementById("hello").textContent = noTrack ? "Prévia (sem rastreio)" : "Olá, " + first + ".";
    var wa = document.getElementById("cta-wa");
    var intro = noTrack ? "Olá, Wesley!" : "Olá, Wesley! Aqui é " + me.name + ".";
    wa.href = "https://wa.me/5511994075149?text=" + encodeURIComponent(intro + " Vi a apresentação do Anúncios em 5 Dias " + market + " e quero conversar sobre anunciar meu serviço.");
    wa.addEventListener("click", function () { send({ event: "whatsapp_click" }); });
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
  setTimeout(function () { input.focus(); }, 50);
  document.getElementById("gate-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = input.value.replace(/\s+/g, " ").trim();
    if (name.length < 2) { document.getElementById("gate-err").textContent = "Escreva seu nome para continuar."; return; }
    me = { id: uid(), name: name.slice(0, 80) };
    set(KEY, JSON.stringify(me));
    last = Date.now(); seconds = 0; active = !document.hidden;
    start();
  });
})();
