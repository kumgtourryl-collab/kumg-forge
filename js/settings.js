// KUMG Forge — Settings engine: theme + 22 languages.
// How translating works: pages are written in English. The language packs in js/lang/ hold the same
// list of phrases in each language. This file swaps any text on the page that exactly matches an
// English phrase (also placeholders, titles and anything the page adds later). Text with no
// translation simply stays in English.

var KUMG_LANGS = {
  en: { name: 'English' },
  sn: { name: 'chiShona' },
  nd: { name: 'isiNdebele' },
  zu: { name: 'isiZulu' },
  xh: { name: 'isiXhosa' },
  st: { name: 'Sesotho' },
  ny: { name: 'Chichewa' },
  sw: { name: 'Kiswahili' },
  af: { name: 'Afrikaans' },
  fr: { name: 'Français' },
  pt: { name: 'Português' },
  es: { name: 'Español' },
  ar: { name: 'العربية', rtl: true },
  zh: { name: '中文（简体）' },
  hi: { name: 'हिन्दी' },
  ru: { name: 'Русский' },
  de: { name: 'Deutsch' },
  it: { name: 'Italiano' },
  tr: { name: 'Türkçe' },
  id: { name: 'Bahasa Indonesia' },
  ja: { name: '日本語' },
  ko: { name: '한국어' }
};

function kumgGetTheme(){
  try { return localStorage.getItem('kumg_theme') || 'dark'; } catch (e){ return 'dark'; }
}
function kumgSetTheme(t){
  try { localStorage.setItem('kumg_theme', t); } catch (e){}
  if (t === 'light') document.documentElement.setAttribute('data-theme','light');
  else document.documentElement.removeAttribute('data-theme');
}

(function(){
  var SKIP = /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE|NOSCRIPT|OPTION|SELECT|INPUT|SVG|IFRAME)$/;
  var ATTRS = ['placeholder', 'title', 'aria-label'];
  var base = (function(){
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/settings\.js(\?.*)?$/, '') : 'js/';
  })();

  var lang = 'en';
  var index = null;                 // English phrase -> position in every pack
  var textRec = new WeakMap();      // text node -> { en, cur, lead, trail }
  var tracked = [];                 // text nodes we have changed
  var attrRec = new WeakMap();      // element -> { attr: { en, cur } }
  var trackedEls = [];
  var observer = null;

  function norm(s){ return s.replace(/\s+/g, ' ').trim(); }

  function stored(){
    try { return localStorage.getItem('kumg_lang'); } catch (e){ return null; }
  }
  function detect(){
    var list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
    for (var i = 0; i < list.length; i++){
      var c = String(list[i] || '').toLowerCase().split('-')[0];
      if (KUMG_LANGS[c]) return c;
    }
    return 'en';
  }
  function current(){
    var c = stored();
    if (c && KUMG_LANGS[c]) return c;
    return detect();
  }

  function tr(en){
    if (lang === 'en' || !index) return en;
    var pack = window.KUMG_PACKS && window.KUMG_PACKS[lang];
    var i = index[en];
    return (pack && i !== undefined && pack[i]) ? pack[i] : en;
  }

  function skipped(el, attrMode){
    for (var n = el; n && n.nodeType === 1; n = n.parentNode){
      if ((!attrMode || n !== el) && SKIP.test(n.nodeName) || n.hasAttribute('data-no-i18n') || n.isContentEditable || (n.id === 'langSelect')) return true;
    }
    return false;
  }

  function doText(n){
    var raw = n.nodeValue, rec = textRec.get(n);
    if (rec && raw === rec.cur){
      var want = rec.lead + tr(rec.en) + rec.trail;
      if (want !== rec.cur){ n.nodeValue = want; rec.cur = want; }
      return;
    }
    var key = norm(raw);
    if (!key || index[key] === undefined){ if (rec) textRec.delete(n); return; }
    if (n.parentNode && skipped(n.parentNode)) return;
    rec = { en: key, lead: /^\s*/.exec(raw)[0], trail: /\s*$/.exec(raw)[0] };
    var out = rec.lead + tr(key) + rec.trail;
    rec.cur = out;
    textRec.set(n, rec);
    tracked.push(n);
    if (out !== raw) n.nodeValue = out;
  }

  function doAttrs(el){
    if (el.nodeType !== 1) return;
    var recs = attrRec.get(el);
    for (var i = 0; i < ATTRS.length; i++){
      var a = ATTRS[i];
      if (!el.hasAttribute(a)) continue;
      var raw = el.getAttribute(a);
      var r = recs && recs[a];
      if (r && raw === r.cur){
        var want = tr(r.en);
        if (want !== r.cur){ el.setAttribute(a, want); r.cur = want; }
        continue;
      }
      var key = norm(raw);
      if (!key || index[key] === undefined) continue;
      if (skipped(el, true)) continue;
      if (!recs){ recs = {}; attrRec.set(el, recs); trackedEls.push(el); }
      var out = tr(key);
      recs[a] = { en: key, cur: out };
      if (out !== raw) el.setAttribute(a, out);
    }
  }

  function walk(root){
    if (!index || !root) return;
    if (root.nodeType === 3){ doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    var start = root.nodeType === 9 ? root.body : root;
    if (!start) return;
    var tw = document.createTreeWalker(start, NodeFilter.SHOW_TEXT, null);
    var n; var list = [];
    while ((n = tw.nextNode())) list.push(n);
    for (var i = 0; i < list.length; i++) doText(list[i]);
    if (start.nodeType === 1){
      doAttrs(start);
      var els = start.querySelectorAll('[placeholder],[title],[aria-label]');
      for (var j = 0; j < els.length; j++) doAttrs(els[j]);
    }
  }

  function revisitAll(){
    var keep = [];
    for (var i = 0; i < tracked.length; i++){
      var n = tracked[i];
      if (n.isConnected){ doText(n); keep.push(n); }
    }
    tracked = keep;
    var keepE = [];
    for (var k = 0; k < trackedEls.length; k++){
      var el = trackedEls[k];
      if (el.isConnected){ doAttrs(el); keepE.push(el); }
    }
    trackedEls = keepE;
  }

  function startObserver(){
    if (observer || !window.MutationObserver || !document.body) return;
    observer = new MutationObserver(function(list){
      if (lang === 'en' && !tracked.length && !trackedEls.length) return;
      for (var i = 0; i < list.length; i++){
        var m = list[i];
        if (m.type === 'childList'){
          for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
        } else if (m.type === 'characterData'){
          doText(m.target);
        } else if (m.type === 'attributes'){
          doAttrs(m.target);
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function loadPack(code, cb){
    if (window.KUMG_PACKS && window.KUMG_PACKS[code]) return cb();
    var s = document.createElement('script');
    s.src = base + 'lang.js';
    s.onload = cb;
    s.onerror = cb;
    document.head.appendChild(s);
  }

  function setDir(){
    var el = document.documentElement;
    el.setAttribute('lang', lang);
    if (KUMG_LANGS[lang] && KUMG_LANGS[lang].rtl) el.setAttribute('dir', 'rtl');
    else el.removeAttribute('dir');
  }

  function activate(){
    setDir();
    var go = function(){
      if (!index){
        var en = window.KUMG_PACKS && window.KUMG_PACKS.en;
        if (!en) return;
        index = {};
        for (var i = 0; i < en.length; i++) index[en[i]] = i;
      }
      walk(document);
      revisitAll();
      startObserver();
    };
    var ready = function(){
      if (lang === 'en' && !index) return;      // nothing was ever translated, nothing to do
      loadPack('en', go);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
    else ready();
  }

  window.kumgGetLang = function(){ return lang; };
  window.kumgSetLang = function(code){
    if (!KUMG_LANGS[code]) code = 'en';
    try { localStorage.setItem('kumg_lang', code); } catch (e){}
    lang = code;
    activate();
  };
  window.kumgT = function(en){ return tr(en); };            // for text a page builds in JavaScript
  window.kumgApplyTranslations = function(){ activate(); };
  window.kumgFillLangSelect = function(select){
    select.innerHTML = '';
    Object.keys(KUMG_LANGS).forEach(function(c){
      var o = document.createElement('option');
      o.value = c; o.textContent = KUMG_LANGS[c].name;
      select.appendChild(o);
    });
    select.value = lang;
  };

  lang = current();
  activate();
})();
