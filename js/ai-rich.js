// KUMG AI: rich answers (headings, lists, tables, diagrams) and hands-free voice chat.
// Everything runs in the user's browser, so it costs nothing extra to run.
(function(){
  'use strict';
  var el = function(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  // ---------- Markdown (built with DOM nodes only, so nothing from the AI can run as code) ----------
  function inline(parent, s){
    var re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))|(\*[^*\n]+\*)/g, last = 0, m;
    while ((m = re.exec(s)) !== null){
      if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index)));
      var t = m[0];
      if (m[1]) parent.appendChild(el('code', 'md-code', t.slice(1, -1)));
      else if (m[2]){ var b = el('strong'); inline(b, t.slice(2, -2)); parent.appendChild(b); }
      else if (m[3]){
        var mm = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(t), a = el('a', null, mm[1]);
        a.href = mm[2]; a.target = '_blank'; a.rel = 'noopener noreferrer'; parent.appendChild(a);
      } else { var i = el('em'); inline(i, t.slice(1, -1)); parent.appendChild(i); }
      last = m.index + t.length;
    }
    if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
  }
  function cells(line){ return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(function(c){ return c.trim(); }); }
  function isSep(line){ return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line) && line.indexOf('-') >= 0; }

  window.kumgMd = function(text){
    var box = el('div', 'md'), lines = String(text || '').replace(/\r/g, '').split('\n'), i = 0;
    while (i < lines.length){
      var ln = lines[i];
      if (!ln.trim()){ i++; continue; }
      var h = /^(#{1,4})\s+(.*)$/.exec(ln);
      if (h){ var hh = el('h' + (h[1].length + 2), 'md-h'); inline(hh, h[2]); box.appendChild(hh); i++; continue; }
      if (/^\s*([-*_])\1{2,}\s*$/.test(ln)){ box.appendChild(el('hr', 'md-hr')); i++; continue; }
      if (ln.indexOf('|') >= 0 && i + 1 < lines.length && isSep(lines[i + 1])){
        var head = cells(ln), wrap = el('div', 'md-tablewrap'), tb = el('table', 'md-table'), th = el('thead'), tr = el('tr');
        head.forEach(function(c){ var x = el('th'); inline(x, c); tr.appendChild(x); }); th.appendChild(tr); tb.appendChild(th);
        var body = el('tbody'); i += 2;
        while (i < lines.length && lines[i].indexOf('|') >= 0 && lines[i].trim()){
          var r = el('tr'); cells(lines[i]).slice(0, head.length).forEach(function(c){ var x = el('td'); inline(x, c); r.appendChild(x); });
          body.appendChild(r); i++;
        }
        tb.appendChild(body); wrap.appendChild(tb); box.appendChild(wrap); continue;
      }
      if (/^\s*>\s?/.test(ln)){
        var q = el('blockquote', 'md-quote'), buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])){ buf.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
        inline(q, buf.join(' ')); box.appendChild(q); continue;
      }
      var ul = /^\s*([-*•])\s+/.test(ln), ol = /^\s*\d+[.)]\s+/.test(ln);
      if (ul || ol){
        var list = el(ol ? 'ol' : 'ul', 'md-list'), re = ol ? /^\s*\d+[.)]\s+/ : /^\s*([-*•])\s+/;
        while (i < lines.length && re.test(lines[i])){
          var li = el('li'); inline(li, lines[i].replace(re, '')); list.appendChild(li); i++;
          while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !re.test(lines[i])){ li.appendChild(document.createTextNode(' ' + lines[i].trim())); i++; }
        }
        box.appendChild(list); continue;
      }
      var buf2 = [];
      while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*•]\s|\s*\d+[.)]\s|\s*>)/.test(lines[i]) && !(lines[i].indexOf('|') >= 0 && i + 1 < lines.length && isSep(lines[i + 1]))){ buf2.push(lines[i]); i++; }
      var p = el('p', 'md-p');
      buf2.forEach(function(l, k){ if (k) p.appendChild(el('br')); inline(p, l); });
      box.appendChild(p);
    }
    return box;
  };

  // ---------- Diagrams (Mermaid, loaded only when an answer contains one) ----------
  var mmLoad = null, mmN = 0;
  function loadMermaid(){
    if (window.mermaid) return Promise.resolve(window.mermaid);
    if (mmLoad) return mmLoad;
    mmLoad = new Promise(function(ok, no){
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js';
      s.onload = function(){
        var light = document.documentElement.getAttribute('data-theme') === 'light';
        window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: light ? 'default' : 'dark', fontFamily: 'system-ui, sans-serif' });
        ok(window.mermaid);
      };
      s.onerror = function(){ mmLoad = null; no(new Error('load')); };
      document.head.appendChild(s);
    });
    return mmLoad;
  }
  window.kumgDiagram = function(code){
    var box = el('div', 'dia'), view = el('div', 'dia-view', 'Drawing diagram…'), bar = el('div', 'dia-bar');
    var src = el('pre', 'dia-src'); src.textContent = code.trim(); src.style.display = 'none';
    var tog = el('button', null, 'Show source'); tog.type = 'button';
    tog.addEventListener('click', function(){ var on = src.style.display === 'none'; src.style.display = on ? 'block' : 'none'; tog.textContent = on ? 'Hide source' : 'Show source'; });
    bar.appendChild(el('span', null, 'Diagram')); bar.appendChild(tog);
    box.appendChild(bar); box.appendChild(view); box.appendChild(src);
    var id = 'kmm' + (++mmN);
    loadMermaid().then(function(m){ return m.render(id, code.trim()); }).then(function(r){
      view.textContent = ''; view.innerHTML = r.svg;
      var svg = view.querySelector('svg'); if (svg){ svg.style.maxWidth = '100%'; svg.style.height = 'auto'; }
    }).catch(function(){
      var junk = document.getElementById('d' + id); if (junk) junk.remove();
      view.textContent = 'Could not draw this diagram. Tap "Show source" to read it.';
    });
    return box;
  };

  // ---------- Voice ----------
  var LANG_TAG = { en:'en-US', sn:'en-ZA', nd:'en-ZA', zu:'zu-ZA', xh:'xh-ZA', st:'en-ZA', ny:'en-ZA', sw:'sw-KE', af:'af-ZA', fr:'fr-FR', pt:'pt-PT', es:'es-ES', ar:'ar-SA', zh:'zh-CN', hi:'hi-IN', ru:'ru-RU', de:'de-DE', it:'it-IT', tr:'tr-TR', id:'id-ID', ja:'ja-JP', ko:'ko-KR' };
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var synth = window.speechSynthesis;
  function tag(){ var c = (window.kumgGetLang && window.kumgGetLang()) || 'en'; return LANG_TAG[c] || 'en-US'; }

  function plain(md){
    return String(md || '')
      .replace(/```mermaid[\s\S]*?```/g, ' I drew a diagram on the screen. ')
      .replace(/```[\s\S]*?```/g, ' I put the code on the screen. ')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/^\s*\|?[\s:|-]{3,}\|?\s*$/gm, ' ')
      .replace(/\|/g, ', ')
      .replace(/[#*_`>~]/g, '')
      .replace(/^\s*[-•]\s+/gm, '')
      .replace(/\s+/g, ' ').trim();
  }
  function chunks(t){
    var out = [], parts = t.match(/[^.!?。！？\n]+[.!?。！？]*/g) || [t], cur = '';
    parts.forEach(function(s){ if ((cur + s).length > 180 && cur){ out.push(cur); cur = s; } else cur += s; });
    if (cur.trim()) out.push(cur);
    return out;
  }
  var speaking = false, speakToken = 0;
  function pickVoice(t){
    var vs = synth.getVoices ? synth.getVoices() : [], base = t.split('-')[0];
    return vs.filter(function(v){ return v.lang === t; })[0] || vs.filter(function(v){ return v.lang && v.lang.toLowerCase().indexOf(base) === 0; })[0] || null;
  }
  function speak(text, done){
    if (!synth){ if (done) done(); return; }
    synth.cancel();
    var tok = ++speakToken, list = chunks(plain(text)), t = tag();
    if (!list.length){ if (done) done(); return; }
    speaking = true;
    (function next(i){
      if (tok !== speakToken) return;
      if (i >= list.length){ speaking = false; if (done) done(); return; }
      var u = new SpeechSynthesisUtterance(list[i]); u.lang = t; var v = pickVoice(t); if (v) u.voice = v;
      u.rate = 1.02; u.onend = function(){ next(i + 1); }; u.onerror = function(){ if (tok === speakToken){ speaking = false; if (done) done(); } };
      synth.speak(u);
    })(0);
  }
  function stopSpeaking(){ speakToken++; speaking = false; if (synth) synth.cancel(); }
  window.kumgSpeak = function(text){ stopSpeaking(); speak(text); };
  window.kumgStopSpeak = stopSpeaking;

  // voice chat overlay
  var ov, orb, stat, said, hint, rec = null, on = false, state = 'idle', quiet = 0, lastPick = '';
  var css = '.vc{position:fixed;inset:0;z-index:300;background:rgba(5,10,8,.96);display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center;color:#E8F5EE}'
    + '.vc.show{display:flex}.vc .orb{width:140px;height:140px;border-radius:50%;border:0;background:radial-gradient(circle at 35% 30%,#2fd68a,#1F9D62 60%,#0B3D2E);box-shadow:0 0 0 0 rgba(31,157,98,.5);cursor:pointer;display:grid;place-items:center}'
    + '.vc .orb svg{width:54px;height:54px;stroke:#04140C;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
    + '.vc.listening .orb{animation:vcp 1.4s infinite}.vc.speaking .orb{animation:vcs .8s infinite alternate}.vc.thinking .orb{opacity:.6}'
    + '@keyframes vcp{0%{box-shadow:0 0 0 0 rgba(31,157,98,.55)}100%{box-shadow:0 0 0 38px rgba(31,157,98,0)}}@keyframes vcs{from{transform:scale(1)}to{transform:scale(1.1)}}'
    + '.vc .st{font-size:18px;font-weight:800}.vc .sd{min-height:48px;max-width:520px;font-size:14.5px;color:#9db3a8;line-height:1.5}.vc .hn{font-size:12px;color:#7A8C84;max-width:420px}'
    + '.vc .end{background:#E5484D;color:#fff;border:0;border-radius:999px;padding:13px 30px;font-size:15px;font-weight:800;cursor:pointer;font-family:inherit}'
    + '.md-h{margin:12px 0 4px;font-size:15.5px;line-height:1.3}h3.md-h{font-size:16.5px}.md-p{margin:6px 0}.md-list{margin:6px 0;padding-left:22px}.md-list li{margin:3px 0}'
    + '.md-code{font-family:var(--mono);font-size:12.5px;background:rgba(31,157,98,.15);padding:1px 5px;border-radius:5px}.md-hr{border:0;border-top:1px solid var(--line);margin:10px 0}'
    + '.md-quote{margin:8px 0;padding:6px 12px;border-left:3px solid var(--green);color:var(--muted)}.md-tablewrap{overflow-x:auto;margin:8px 0}.md-table{border-collapse:collapse;font-size:13px;min-width:100%}'
    + '.md-table th,.md-table td{border:1px solid var(--line);padding:6px 9px;text-align:left;vertical-align:top}.md-table th{background:rgba(31,157,98,.15)}'
    + '.dia{margin:10px 0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--black)}[data-theme="light"] .dia{background:#fff}'
    + '.dia-bar{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:rgba(31,157,98,.15);font-size:10.5px;text-transform:uppercase;letter-spacing:1px;color:var(--green);font-weight:800}'
    + '.dia-bar button,.spk{background:transparent;border:1px solid var(--line);color:var(--green);border-radius:8px;padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer;font-family:inherit}'
    + '.dia-view{padding:10px;overflow-x:auto;font-size:12px;color:var(--muted);text-align:center}.dia-src{margin:0;padding:10px;font-size:12px;overflow-x:auto;white-space:pre;border-top:1px solid var(--line)}'
    + '.spk{margin-top:8px;display:inline-block}.msg.assistant{white-space:normal}';
  function build(){
    if (ov) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    ov = el('div', 'vc'); ov.setAttribute('data-no-i18n', '');
    orb = el('button', 'orb'); orb.type = 'button'; orb.setAttribute('aria-label', 'Tap to talk');
    orb.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
    stat = el('div', 'st'); said = el('div', 'sd'); hint = el('div', 'hn', 'Talk naturally. Tap the circle to interrupt. Voice replies are short; type a question for diagrams and long answers.');
    var end = el('button', 'end', 'End voice chat'); end.type = 'button';
    ov.appendChild(orb); ov.appendChild(stat); ov.appendChild(said); ov.appendChild(hint); ov.appendChild(end);
    document.body.appendChild(ov);
    end.addEventListener('click', stopVoice);
    orb.addEventListener('click', function(){ if (state === 'speaking'){ stopSpeaking(); listen(); } else if (state === 'idle') listen(); });
  }
  function setState(s, msg){
    state = s; ov.className = 'vc show ' + s;
    stat.textContent = msg || { listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…', idle: 'Tap the circle and talk' }[s];
  }
  function listen(){
    if (!on) return;
    try { rec && rec.abort(); } catch (e){}
    rec = new SR(); rec.lang = tag(); rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    var finalText = '', gotAny = false;
    rec.onstart = function(){ setState('listening'); };
    rec.onresult = function(ev){
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++){
        if (ev.results[i].isFinal) finalText += ev.results[i][0].transcript; else interim += ev.results[i][0].transcript;
      }
      gotAny = true; said.textContent = (finalText + interim).trim();
    };
    rec.onerror = function(e){
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed'){ stopVoice(); alert('Microphone is blocked. Allow the microphone for this site in your browser settings and try again.'); }
    };
    rec.onend = function(){
      if (!on || state !== 'listening') return;
      var t = finalText.trim();
      if (!t){
        quiet++;
        if (quiet >= 3){ setState('idle', 'Paused. Tap the circle to talk.'); return; }
        return listen();
      }
      quiet = 0; ask(t);
    };
    try { rec.start(); } catch (e){}
  }
  function ask(t){
    setState('thinking'); said.textContent = t;
    window.kumgAiSend(t, { voice: true }).then(function(reply){
      if (!on) return;
      reply = reply || 'Sorry, I could not answer that.';
      setState('speaking'); said.textContent = plain(reply).slice(0, 220);
      speak(reply, function(){ if (on) listen(); });
    }).catch(function(){ if (on){ setState('idle', 'Something went wrong. Tap the circle.'); } });
  }
  function startVoice(){
    if (!SR || !synth){ alert('Voice chat needs a browser with speech support, like Chrome on Android or Safari on iPhone. You can still type to KUMG AI.'); return; }
    build(); on = true; quiet = 0; said.textContent = ''; setState('listening');
    if (synth.getVoices) synth.getVoices();
    listen();
  }
  function stopVoice(){
    on = false; try { rec && rec.abort(); } catch (e){} stopSpeaking();
    if (ov) ov.className = 'vc'; state = 'idle';
  }
  window.kumgStartVoice = startVoice;

  // microphone button next to the composer
  function addMic(){
    var attach = document.getElementById('attachBtn');
    if (!attach || document.getElementById('micBtn')) return;
    var b = el('button', 'circle-btn'); b.id = 'micBtn'; b.type = 'button'; b.title = 'Voice chat'; b.setAttribute('aria-label', 'Voice chat');
    b.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
    b.addEventListener('click', startVoice);
    attach.parentNode.insertBefore(b, attach);
    var st = document.createElement('style'); st.textContent = css; if (!ov) document.head.appendChild(st);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addMic); else addMic();

  window.kumgSpeakButton = function(text){
    var b = el('button', 'spk', '🔊 Listen'); b.type = 'button';
    var playing = false;
    b.addEventListener('click', function(){
      if (playing){ stopSpeaking(); playing = false; b.textContent = '🔊 Listen'; return; }
      playing = true; b.textContent = '⏹ Stop'; stopSpeaking(); speak(text, function(){ playing = false; b.textContent = '🔊 Listen'; });
    });
    return b;
  };
})();
