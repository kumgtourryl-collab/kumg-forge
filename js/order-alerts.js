// KUMG: tells shop owners when a new order arrives (a pill with the count, a beep and a buzz).
// Runs only while the page is open and visible. Looks only at the owner's own orders (RLS).
(function(){
  if (typeof db === 'undefined') return;
  var userId = null, last = null, pill = null, timer = null, busy = false;
  var key = function(){ return 'kumg_orders_seen_' + userId; };

  function css(){
    var s = document.createElement('style');
    s.textContent = '.ord-pill{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(86px + env(safe-area-inset-bottom));z-index:90;display:none;align-items:center;gap:8px;'
      + 'background:#1F9D62;color:#04140C;font:800 13px/1 system-ui,sans-serif;padding:11px 15px;border-radius:999px;text-decoration:none;box-shadow:0 6px 22px rgba(0,0,0,.35)}'
      + '.ord-pill.show{display:inline-flex;animation:ordp .6s ease 2}@keyframes ordp{50%{transform:scale(1.08)}}';
    document.head.appendChild(s);
  }
  function beep(){
    try {
      var C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 880; g.gain.value = 0.05; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.18);
      setTimeout(function(){ try { c.close(); } catch (e){} }, 600);
    } catch (e){}
    try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e){}
  }
  function show(n, shopId, shops){
    if (!pill){
      pill = document.createElement('a'); pill.className = 'ord-pill'; pill.setAttribute('data-no-i18n', '');
      document.body.appendChild(pill);
    }
    if (n <= 0){ pill.className = 'ord-pill'; return; }
    pill.textContent = '🛒 ' + n + ' new order' + (n === 1 ? '' : 's');
    pill.href = shops === 1 && shopId ? 'store-orders.html?id=' + encodeURIComponent(shopId) : 'store.html';
    pill.className = 'ord-pill show';
  }
  async function check(){
    if (busy || !userId || document.hidden) return;
    busy = true;
    try {
      var r = await db.from('shop_orders').select('id, shop_id').eq('status', 'new').order('created_at', { ascending: false }).limit(200);
      if (r.error) return;
      var rows = r.data || [], n = rows.length, ids = {};
      rows.forEach(function(o){ ids[o.shop_id] = 1; });
      var shops = Object.keys(ids).length;
      show(n, rows[0] && rows[0].shop_id, shops);
      var seen = last;
      if (seen === null){ try { seen = Number(localStorage.getItem(key())); } catch (e){ seen = 0; } if (isNaN(seen)) seen = 0; }
      if (n > seen) beep();
      last = n;
      try { localStorage.setItem(key(), String(n)); } catch (e){}
    } finally { busy = false; }
  }
  var API = 'https://kumg-forge.onrender.com';
  function b64(s){
    var pad = '='.repeat((4 - s.length % 4) % 4), raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  async function subscribe(){
    var reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    var k = await (await fetch(API + '/api/push/key')).json();
    if (!k.key) throw new Error('no key');
    var sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) });
    var s = await db.auth.getSession();
    await fetch(API + '/api/push/subscribe', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + s.data.session.access_token },
      body: JSON.stringify({ subscription: sub.toJSON() }) });
  }
  function offerPush(){
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    if (Notification.permission === 'granted'){ subscribe().catch(function(){}); return; }
    if (Notification.permission !== 'default') return;
    try { if (localStorage.getItem('kumg_push_no')) return; } catch (e){}
    var b = document.createElement('div'); b.setAttribute('data-no-i18n', '');
    b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(150px + env(safe-area-inset-bottom));z-index:95;background:#13201a;color:#E8F5EE;border:1px solid #1F9D62;border-radius:14px;padding:12px 14px;font:600 13px/1.4 system-ui,sans-serif;display:flex;gap:10px;align-items:center;flex-wrap:wrap';
    var t = document.createElement('div'); t.style.flex = '1 1 180px'; t.textContent = 'Get an alert on your phone when an order comes in, even when KUMG is closed.';
    var on = document.createElement('button'); on.textContent = 'Turn on'; on.style.cssText = 'background:#1F9D62;color:#04140C;border:0;border-radius:10px;padding:9px 14px;font-weight:800;cursor:pointer;font-family:inherit';
    var no = document.createElement('button'); no.textContent = 'Not now'; no.style.cssText = 'background:transparent;color:#9db3a8;border:0;padding:9px;font-weight:700;cursor:pointer;font-family:inherit';
    b.appendChild(t); b.appendChild(on); b.appendChild(no); document.body.appendChild(b);
    on.onclick = async function(){
      try { var p = await Notification.requestPermission(); b.remove(); if (p === 'granted') await subscribe(); } catch (e){ b.remove(); }
    };
    no.onclick = function(){ try { localStorage.setItem('kumg_push_no', '1'); } catch (e){} b.remove(); };
  }
  function start(){
    css();
    setTimeout(offerPush, 4000);
    check();
    timer = setInterval(check, 45000);
    document.addEventListener('visibilitychange', function(){ if (!document.hidden) check(); });
  }
  db.auth.getSession().then(function(s){
    var u = s && s.data && s.data.session && s.data.session.user;
    if (!u) return;
    userId = u.id;
    // only people who own a shop need this
    db.from('shops').select('id', { count: 'exact', head: true }).eq('owner', userId).then(function(r){
      if (r && !r.error && (r.count || 0) > 0) start();
    });
  });
})();
