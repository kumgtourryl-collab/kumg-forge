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
  function utter(text, cb){
    var t = tag(), u = new SpeechSynthesisUtterance(text); u.lang = t;
    var v = pickVoice(t); if (v) u.voice = v;
    u.rate = 1.02; u.onend = cb; u.onerror = cb; synth.speak(u);
  }
  // speaks sentence by sentence while the answer is still arriving
  function streamSpeaker(allDone){
    synth.cancel();
    var buf = '', q = [], busy = false, ended = false, tok = ++speakToken;
    speaking = true;
    function pump(){
      if (tok !== speakToken || busy) return;
      var s = q.shift();
      if (!s){ if (ended){ speaking = false; allDone(); } return; }
      busy = true; utter(s, function(){ busy = false; pump(); });
    }
    return {
      push: function(t){
        buf += t; var m;
        while ((m = /^([\s\S]*?(?:[.!?]\s|[。！？]))/.exec(buf))){
          buf = buf.slice(m[0].length); var s = plain(m[1]); if (s) q.push(s);
        }
        pump();
      },
      end: function(){ var r = plain(buf); buf = ''; if (r) q.push(r); ended = true; pump(); }
    };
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
    var css = '.vc{position:fixed;inset:0;overflow-y:auto;z-index:300;background:rgba(5,10,8,.96);display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:24px;text-align:center;color:#E8F5EE}'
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
  var CALL_CSS = '.vc .ctl{display:flex;gap:14px;align-items:center;justify-content:center;flex-wrap:wrap}'
    + '.vc .rb{width:62px;height:62px;border-radius:50%;border:1px solid #2a3a33;background:#13201a;color:#E8F5EE;cursor:pointer;display:grid;place-items:center;font-size:11px;font-weight:800;font-family:inherit}'
    + '.vc .rb.on{background:#E8F5EE;color:#04140C}.vc .rb.red{background:#E5484D;border-color:#E5484D;color:#fff;width:72px;height:72px}'
    + '.vc .tm{font-size:13px;color:#9db3a8;font-variant-numeric:tabular-nums}.vc .cap{max-width:520px;width:100%;text-align:left;font-size:14px;line-height:1.5;min-height:92px}'
    + '.vc .cap div{margin:3px 0;word-break:break-word}.vc .cap b{color:#2fd68a}.vc .cap .me b{color:#9db3a8}.vc .nm{font-size:13px;color:#7A8C84}'
    + '.vc.ring .orb{animation:vcp 1s infinite}';
  var ov, orb, stat, tmEl, capMe, capAi, btnMute, btnHead, rec = null;
  var on = false, state = 'idle', callId = null, secsLeft = 0, tick = null, t0 = 0, lastActive = 0, muted = false, headphones = false, warned = false, abortCtl = null;
  function build(){
    if (ov) return;
    var st = document.createElement('style'); st.textContent = css + CALL_CSS; document.head.appendChild(st);
    ov = el('div', 'vc'); ov.setAttribute('data-no-i18n', '');
    ov.appendChild(el('div', 'nm', 'KUMG AI'));
    orb = el('button', 'orb'); orb.type = 'button'; orb.setAttribute('aria-label', 'Tap to interrupt');
    orb.innerHTML = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
    stat = el('div', 'st'); tmEl = el('div', 'tm');
    var cap = el('div', 'cap'); capMe = el('div', 'me'); capAi = el('div', 'ai'); cap.appendChild(capMe); cap.appendChild(capAi);
    var ctl = el('div', 'ctl');
    btnMute = el('button', 'rb', 'Mute'); btnMute.type = 'button';
    var end = el('button', 'rb red', 'End'); end.type = 'button';
    btnHead = el('button', 'rb', 'Phones'); btnHead.type = 'button'; btnHead.title = 'Headphones on: you can interrupt by just talking';
    ctl.appendChild(btnMute); ctl.appendChild(end); ctl.appendChild(btnHead);
    ov.appendChild(orb); ov.appendChild(stat); ov.appendChild(tmEl); ov.appendChild(cap); ov.appendChild(ctl);
    ov.appendChild(el('div', 'hn', 'Using the phone speaker? Leave Phones off and tap the circle to interrupt. With headphones, switch Phones on and just talk over it.'));
    document.body.appendChild(ov);
    end.addEventListener('click', function(){ endCall(); });
    btnMute.addEventListener('click', function(){
      muted = !muted; btnMute.classList.toggle('on', muted); btnMute.textContent = muted ? 'Unmute' : 'Mute';
      if (muted){ try { rec && rec.abort(); } catch (e){} if (state === 'listening') setState('muted'); }
      else if (state === 'muted') listen();
    });
    btnHead.addEventListener('click', function(){ headphones = !headphones; btnHead.classList.toggle('on', headphones); });
    orb.addEventListener('click', function(){ if (state === 'speaking' || state === 'thinking') interrupt(); });
  }
  function fmt(n){ n = Math.max(0, Math.floor(n)); return Math.floor(n / 60) + ':' + ('0' + (n % 60)).slice(-2); }
  function setState(s, msg){
    state = s; ov.className = 'vc show ' + s;
    stat.textContent = msg || { listening: 'Listening…', thinking: 'Thinking…', speaking: 'KUMG AI is talking', muted: 'You are muted', ring: 'Calling KUMG AI…', idle: 'Paused' }[s];
  }
  function ring(){
    try {
      var C = window.AudioContext || window.webkitAudioContext, c = new C();
      [0, 0.45].forEach(function(d){ var o = c.createOscillator(), g = c.createGain(); o.frequency.value = 440; g.gain.value = 0.04; o.connect(g); g.connect(c.destination); o.start(c.currentTime + d); o.stop(c.currentTime + d + 0.3); });
      setTimeout(function(){ try { c.close(); } catch (e){} }, 1500);
    } catch (e){}
  }
  function interrupt(){
    if (abortCtl){ try { abortCtl.abort(); } catch (e){} abortCtl = null; }
    stopSpeaking(); listen();
  }
  function listen(){
    if (!on || muted) return;
    try { rec && rec.abort(); } catch (e){}
    var r = new SR(); rec = r; r.lang = tag(); r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    var finalText = '', heard = false, wasSpeaking = state === 'speaking';
    r.onstart = function(){ if (!wasSpeaking) setState('listening'); };
    r.onresult = function(ev){
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++){
        if (ev.results[i].isFinal) finalText += ev.results[i][0].transcript; else interim += ev.results[i][0].transcript;
      }
      var said = (finalText + interim).trim();
      if (!said) return;
      if (wasSpeaking && !heard){            // the user talked over KUMG AI (headphones mode)
        if (abortCtl){ try { abortCtl.abort(); } catch (e){} abortCtl = null; }
        stopSpeaking(); setState('listening');
      }
      heard = true; lastActive = Date.now(); capMe.innerHTML = ''; var b = el('b', null, 'You: '); capMe.appendChild(b); capMe.appendChild(document.createTextNode(said));
    };
    r.onerror = function(e){
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed'){ endCall('Microphone is blocked. Allow the microphone for this site in your browser settings.'); }
    };
    r.onend = function(){
      if (!on || rec !== r || muted) return;
      var t = finalText.trim();
      if (!t){
        if (state === 'speaking' && headphones) return listen();   // keep an ear open while it talks
        if (state === 'speaking') return;
        if (Date.now() - lastActive > 60000) return endCall('Call ended because it was quiet.');
        return listen();
      }
      ask(t);
    };
    try { r.start(); } catch (e){}
  }
  function ask(t){
    setState('thinking'); lastActive = Date.now();
    capAi.innerHTML = '';
    var sp = streamSpeaker(function(){ if (!on) return; if (callEndAfterSpeech){ endCall(); return; } lastActive = Date.now(); setState('listening'); listen(); });
    var started = false, shown = '', myCtl = new AbortController(); abortCtl = myCtl;
    window.kumgAiSend(t, { voice: true, callId: callId, signal: myCtl.signal, onText: function(d){
      if (!on || abortCtl !== myCtl) return;
      if (!started){ started = true; setState('speaking'); if (headphones) listen(); }
      shown += d; capAi.innerHTML = ''; capAi.appendChild(el('b', null, 'KUMG AI: ')); capAi.appendChild(document.createTextNode(plain(shown).slice(-220))); sp.push(d);
    } }).then(function(reply){
      if (!on || abortCtl !== myCtl) return;
      var reason = window.kumgLastReason;
      reply = reply || 'Sorry, I could not answer that.';
      if (!started){ setState('speaking'); sp.push(reply + ' '); capAi.textContent = plain(reply).slice(0, 220); }
      if (reason === 'call_time' || reason === 'call_over') callEndAfterSpeech = true;
      sp.end();
    }).catch(function(){ if (on && abortCtl === myCtl){ setState('idle', 'Something went wrong. Tap the circle.'); } });
  }
  var callEndAfterSpeech = false;
  function startClock(){
    t0 = Date.now(); warned = false;
    tick = setInterval(function(){
      var left = secsLeft - (Date.now() - t0) / 1000;
      tmEl.textContent = fmt((Date.now() - t0) / 1000) + ' · ' + fmt(left) + ' left today';
      if (left <= 30 && !warned && on){ warned = true; capAi.textContent = 'About 30 seconds left today.'; }
      if (left <= 0 && on){ endCall('Your call time for today is up.'); }
    }, 500);
  }
  async function startVoice(){
    if (!SR || !synth){ alert('Voice calls need a browser with speech support, like Chrome on Android or Safari on iPhone. You can still type to KUMG AI.'); return; }
    build(); capMe.textContent = ''; capAi.textContent = ''; tmEl.textContent = '';
    setState('ring'); ov.className = 'vc show ring';
    var r = await window.kumgCallApi('/api/ai/call/start', {});
    if (!r.ok){ ov.className = 'vc'; alert((r.json && r.json.error) || 'Could not start the call. Check your internet and try again.'); return; }
    on = true; muted = false; btnMute.classList.remove('on'); btnMute.textContent = 'Mute';
    callId = r.json.callId; secsLeft = r.json.remaining; lastActive = Date.now(); callEndAfterSpeech = false;
    ring();
    if (synth.getVoices) synth.getVoices();
    setTimeout(function(){
      if (!on) return;
      startClock(); setState('speaking');
      capAi.textContent = ''; capAi.appendChild(el('b', null, 'KUMG AI: ')); capAi.appendChild(document.createTextNode('Hi! It\'s KUMG AI. What\'s on your mind?'));
      speak('Hi! It\'s KUMG AI. What\'s on your mind?', function(){ if (on){ lastActive = Date.now(); setState('listening'); listen(); } });
    }, 1300);
  }
  function endCall(msg){
    var id = callId; callId = null;
    on = false; clearInterval(tick); tick = null;
    if (abortCtl){ try { abortCtl.abort(); } catch (e){} abortCtl = null; }
    try { rec && rec.abort(); } catch (e){}
    stopSpeaking();
    if (id) window.kumgCallApi('/api/ai/call/end', { callId: id });
    if (ov) ov.className = 'vc'; state = 'idle';
    if (msg) setTimeout(function(){ alert(msg); }, 50);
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
