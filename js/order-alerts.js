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
  function start(){
    css();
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
