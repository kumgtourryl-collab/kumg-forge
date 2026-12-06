// KUMG: share a shop (QR code, WhatsApp, copy link). Call kumgShare({ url, title }).
(function(){
  var sheet, qrImg, urlBox, titleEl, cur = {}, libLoading = null;
  var el = function(t, c, x){ var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };

  function lib(){
    if (window.qrcode) return Promise.resolve();
    if (libLoading) return libLoading;
    libLoading = new Promise(function(ok, no){
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
      s.onload = ok; s.onerror = function(){ libLoading = null; no(); };
      document.head.appendChild(s);
    });
    return libLoading;
  }
  function qrDataUrl(text){
    var q = window.qrcode(0, 'M'); q.addData(text); q.make();
    var n = q.getModuleCount(), cell = 8, pad = 4 * cell, size = n * cell + pad * 2;
    var c = document.createElement('canvas'); c.width = c.height = size;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.fillStyle = '#04140C';
    for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(pad + k * cell, pad + r * cell, cell, cell);
    return c.toDataURL('image/png');
  }
  function toast(m){
    var t = document.getElementById('toast'); if (!t){ alert(m); return; }
    t.textContent = m; t.classList.add('show'); setTimeout(function(){ t.classList.remove('show'); }, 2200);
  }
  function build(){
    if (sheet) return;
    var st = document.createElement('style');
    st.textContent = '.shr-bg{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.6);display:none;align-items:flex-end;justify-content:center}.shr-bg.show{display:flex}'
      + '.shr{width:100%;max-width:520px;background:var(--card,#111);color:var(--mint,#E8F5EE);border-radius:20px 20px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom));text-align:center;font-family:inherit}'
      + '.shr h3{margin:0 0 4px;font-size:17px}.shr .u{font-size:12px;color:var(--muted,#7A8C84);word-break:break-all;margin:6px 0 12px}.shr img{width:200px;height:200px;border-radius:12px;background:#fff;margin:6px auto;display:block}'
      + '.shr .row{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:10px}.shr button,.shr a.b{flex:1 1 140px;border:0;border-radius:12px;padding:12px;font-weight:800;font-size:14px;cursor:pointer;font-family:inherit;text-decoration:none;color:#04140C;background:#1F9D62;text-align:center}'
      + '.shr button.g{background:transparent;border:1px solid var(--line,#2a3a33);color:var(--mint,#E8F5EE)}';
    document.head.appendChild(st);
    sheet = el('div', 'shr-bg'); sheet.setAttribute('data-no-i18n', '');
    var box = el('div', 'shr');
    titleEl = el('h3', null, 'Share'); box.appendChild(titleEl);
    box.appendChild(el('div', null, 'Scan the code or send the link')).style.cssText = 'font-size:12.5px;color:var(--muted,#7A8C84)';
    qrImg = el('img'); qrImg.alt = 'QR code'; box.appendChild(qrImg);
    urlBox = el('div', 'u'); box.appendChild(urlBox);
    var row = el('div', 'row');
    var wa = el('a', 'b', 'WhatsApp'); wa.id = 'shrWa'; wa.target = '_blank'; wa.rel = 'noopener noreferrer';
    var cp = el('button', 'g', 'Copy link'); cp.type = 'button';
    var dl = el('button', 'g', 'Save QR'); dl.type = 'button';
    var nat = el('button', 'g', 'More…'); nat.type = 'button'; nat.id = 'shrNative';
    row.appendChild(wa); row.appendChild(cp); row.appendChild(dl); row.appendChild(nat); box.appendChild(row);
    var close = el('button', 'g', 'Close'); close.type = 'button'; close.style.cssText = 'margin-top:10px;width:100%'; box.appendChild(close);
    sheet.appendChild(box); document.body.appendChild(sheet);
    sheet.addEventListener('click', function(e){ if (e.target === sheet) sheet.classList.remove('show'); });
    close.addEventListener('click', function(){ sheet.classList.remove('show'); });
    cp.addEventListener('click', function(){
      var done = function(){ toast('Link copied'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cur.url).then(done, function(){ fallback(); });
      else fallback();
      function fallback(){ var t = document.createElement('textarea'); t.value = cur.url; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); done(); } catch (e){ toast('Press and hold the link to copy'); } t.remove(); }
    });
    dl.addEventListener('click', function(){
      if (!qrImg.src) return;
      var a = document.createElement('a'); a.href = qrImg.src; a.download = (cur.file || 'kumg-shop') + '-qr.png'; document.body.appendChild(a); a.click(); a.remove();
      toast('QR saved. If nothing happened, press and hold the code to save it.');
    });
    nat.addEventListener('click', function(){ if (navigator.share) navigator.share({ title: cur.title, text: cur.text, url: cur.url }).catch(function(){}); });
    if (!navigator.share) nat.style.display = 'none';
  }
  window.kumgShare = function(o){
    build();
    var title = o.title || 'my shop';
    cur = { url: o.url, title: title, file: String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop',
            text: 'Check out ' + title + ' on KUMG: ' + o.url };
    titleEl.textContent = 'Share ' + title; urlBox.textContent = o.url;
    document.getElementById('shrWa').href = 'https://wa.me/?text=' + encodeURIComponent(cur.text);
    qrImg.removeAttribute('src'); qrImg.style.visibility = 'hidden';
    sheet.classList.add('show');
    lib().then(function(){ qrImg.src = qrDataUrl(o.url); qrImg.style.visibility = 'visible'; }).catch(function(){ urlBox.textContent = o.url + '  (QR code needs internet)'; });
  };
  window.kumgShopUrl = function(slug){
    return location.origin + location.pathname.replace(/[^/]*$/, '') + 'store-public.html?slug=' + encodeURIComponent(slug);
  };
})();
