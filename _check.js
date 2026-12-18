
(function(){
'use strict';

var PROXY = 'https://raqm-proxy.amrs2715.workers.dev/search';
var CACHE_KEY = 'raqm_plat_v1';
var CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
var MAX_SHOW = 5;

var $ = function(id){ return document.getElementById(id); };

var PLATS = [
  { id:'facebook',  name:'فيسبوك',      dom:['facebook.com'] },
  { id:'instagram', name:'انستجرام',    dom:['instagram.com'] },
  { id:'tiktok',    name:'تيك توك',     dom:['tiktok.com'] },
  { id:'linkedin',  name:'لينكد إن',    dom:['linkedin.com'] },
  { id:'x',         name:'X (تويتر)',   dom:['x.com','twitter.com'] },
  { id:'youtube',   name:'يوتيوب',      dom:['youtube.com','youtu.be'] },
  { id:'olx',       name:'أوليكس',      dom:['olx.com.eg'] },
  { id:'dubizzle',  name:'دوبيزل',      dom:['dubizzle.com.eg'] }
];

var state = { cur:null, timer:null, cache:{}, run:0, lastQ:'', groups:{}, done:0 };

function toAsciiDigits(s){
  return String(s == null ? '' : s)
    .replace(/[\u0660-\u0669]/g, function(d){ return String(d.charCodeAt(0) - 0x0660); })
    .replace(/[\u06F0-\u06F9]/g, function(d){ return String(d.charCodeAt(0) - 0x06F0); });
}
function digitsOf(s){ return toAsciiDigits(s).replace(/\D+/g, ''); }
function iso(s){ return '\u2066' + s + '\u2069'; }

function parseNumber(raw){
  var d = digitsOf(raw);
  if(!d) return null;
  if(d.indexOf('00') === 0 && d.slice(2).indexOf('20') === 0) d = d.slice(2);
  var local = null;
  if(d.indexOf('20') === 0 && d.length === 12) local = '0' + d.slice(2);
  else if(d.indexOf('01') === 0 && d.length === 11) local = d;
  else if(d.charAt(0) === '1' && d.length === 10) local = '0' + d;
  else if(d.charAt(0) === '0' && d.length >= 9) local = d;
  else if(d.length >= 8) local = d;
  if(!local) return null;
  var bare = (local.indexOf('0') !== 0 && local.indexOf('20') === 0) ? local : '20' + local.replace(/^0+/, '');
  var forms = [];
  [local, bare, local.replace(/^0+/, '')].forEach(function(f){
    if(f && f.length >= 9 && forms.indexOf(f) === -1) forms.push(f);
  });
  return { local:local, intl:'+' + bare, bare:bare, forms:forms, digits:d,
           valid:/^01[0125][0-9]{8}$/.test(local) };
}

function norm(s){ return toAsciiDigits(s).replace(/\D+/g, ''); }

function mentions(r, c){
  var url = String(r.url || '');
  try{ url = decodeURIComponent(url); }catch(e){}
  var hay = norm(String(r.title || '') + ' ' + String(r.content || '') + ' ' + url);
  for(var i = 0; i < c.forms.length; i++){
    if(hay.indexOf(c.forms[i]) !== -1) return true;
  }
  return false;
}

function hostOk(url, doms){
  var m = String(url).match(/^https?:\/\/([^\/?#:]+)/i);
  if(!m) return false;
  var h = m[1].toLowerCase().replace(/^www\./, '');
  for(var i = 0; i < doms.length; i++){
    var d = doms[i];
    if(h === d || h.slice(-(d.length + 1)) === '.' + d) return true;
  }
  return false;
}

function google(q){ return 'https://www.google.com/search?q=' + encodeURIComponent(q); }
function siteQuery(v, domain){ return google('"' + v + '" site:' + domain); }

var SOURCES = [
  { name:'جوجل',        url:function(c){ return google('"' + c.local + '"'); } },
  { name:'تروكولر',     url:function(c){ return 'https://www.truecaller.com/search/eg/' + c.bare; } },
  { name:'واتساب',      url:function(c){ return 'https://wa.me/' + c.bare; } },
  { name:'فيسبوك',      url:function(c){ return siteQuery(c.local, 'facebook.com'); } },
  { name:'انستجرام',    url:function(c){ return siteQuery(c.local, 'instagram.com'); } },
  { name:'تيك توك',     url:function(c){ return siteQuery(c.local, 'tiktok.com'); } },
  { name:'أوليكس',      url:function(c){ return siteQuery(c.local, 'olx.com.eg'); } },
  { name:'دوبيزل',      url:function(c){ return siteQuery(c.local, 'dubizzle.com.eg'); } },
  { name:'تليجرام',     url:function(c){ return siteQuery(c.local, 't.me'); } },
  { name:'خرائط جوجل',  url:function(c){ return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.local); } },
  { name:'يوتيوب',      url:function(c){ return siteQuery(c.local, 'youtube.com'); } },
  { name:'لينكد إن',    url:function(c){ return siteQuery(c.local, 'linkedin.com'); } }
];
var BULK = ['جوجل', 'تروكولر', 'واتساب', 'فيسبوك', 'خرائط جوجل'];

function setStatus(text, kind){
  var s = $('status');
  s.textContent = text || '';
  s.className = kind || '';
  $('retry').style.display = (kind === 'err') ? 'block' : 'none';
}
function clearNode(n){ while(n.firstChild) n.removeChild(n.firstChild); }

/* ---------- cache ---------- */
function loadCache(){
  try{
    var raw = window.localStorage.getItem(CACHE_KEY);
    var o = raw ? JSON.parse(raw) : null;
    state.cache = (o && typeof o === 'object') ? o : {};
  }catch(e){ state.cache = {}; }
}
function saveCache(){
  try{ window.localStorage.setItem(CACHE_KEY, JSON.stringify(state.cache)); }catch(e){}
}

/* ---------- per-platform search ---------- */
function searchOne(p, c){
  var body = { query: c.local, include_domains: p.dom, max_results: 8, search_depth: 'basic' };
  var ctl = null, timer = null;
  try{ ctl = new AbortController(); timer = setTimeout(function(){ try{ ctl.abort(); }catch(e){} }, 20000); }catch(e){ ctl = null; }
  return fetch(PROXY, {
    method:'POST',
    headers:{ 'Content-Type':'application/json' },
    body: JSON.stringify(body),
    signal: ctl ? ctl.signal : undefined
  }).then(function(res){
    if(timer) clearTimeout(timer);
    if(!res.ok) throw new Error('http' + res.status);
    return res.json();
  }).then(function(d){
    var out = [], seen = {};
    var list = (d && d.results) ? d.results : [];
    for(var i = 0; i < list.length; i++){
      var r = list[i];
      if(!r || !r.url) continue;
      if(!hostOk(r.url, p.dom)) continue;
      if(seen[r.url]) continue;
      seen[r.url] = 1;
      out.push({
        t: String(r.title || r.url),
        u: String(r.url),
        s: String(r.content || '').replace(/\s+/g, ' ').slice(0, 240),
        m: mentions(r, c)
      });
    }
    return out;
  });
}

/* ---------- rendering ---------- */
function hostOf(url){
  var m = String(url).match(/^https?:\/\/([^\/?#]+)/i);
  return m ? m[1].replace(/^www\./i, '') : String(url);
}

function card(it, soft){
  var a = document.createElement('a');
  a.className = 'res' + (soft ? ' soft' : '');
  a.href = it.u;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  var t = document.createElement('span'); t.className = 'rt'; t.textContent = it.t;
  var u = document.createElement('span'); u.className = 'ru'; u.textContent = hostOf(it.u);
  a.appendChild(t); a.appendChild(u);
  if(it.s){ var s = document.createElement('span'); s.className = 'rs'; s.textContent = it.s; a.appendChild(s); }
  if(soft){ var g = document.createElement('span'); g.className = 'tag'; g.textContent = 'مش متأكد إن الرقم فيه'; a.appendChild(g); }
  return a;
}

function buildGroups(c){
  var box = $('results');
  clearNode(box);
  state.groups = {};
  state.done = 0;
  for(var i = 0; i < PLATS.length; i++){
    var p = PLATS[i];
    var sec = document.createElement('section'); sec.className = 'pgroup';
    var h = document.createElement('h2'); h.className = 'phead';
    var nm = document.createElement('span'); nm.textContent = p.name;
    var bd = document.createElement('span'); bd.className = 'badge wait'; bd.textContent = 'بيدور…';
    h.appendChild(nm); h.appendChild(bd);
    var body = document.createElement('div'); body.className = 'pbody';
    var pe = document.createElement('div'); pe.className = 'pempty'; pe.textContent = 'بيدور…';
    body.appendChild(pe);
    sec.appendChild(h); sec.appendChild(body);
    box.appendChild(sec);
    state.groups[p.id] = { badge: bd, body: body };
  }
}

function fillGroup(p, items, err){
  var g = state.groups[p.id];
  if(!g) return;
  clearNode(g.body);
  if(err){
    g.badge.className = 'badge none'; g.badge.textContent = 'مش متاح دلوقتي';
    var e = document.createElement('div'); e.className = 'pempty';
    e.textContent = 'مش عارف أجيب نتايج من هنا. جرب «جرب تاني»، أو افتح البحث بنفسك من تحت.';
    g.body.appendChild(e);
    return;
  }
  if(!items || !items.length){
    g.badge.className = 'badge none'; g.badge.textContent = 'مفيش نتايج';
    var z = document.createElement('div'); z.className = 'pempty'; z.textContent = 'مفيش نتايج';
    g.body.appendChild(z);
    return;
  }
  var yes = [], maybe = [], i;
  for(i = 0; i < items.length; i++){ (items[i].m ? yes : maybe).push(items[i]); }
  if(yes.length){
    g.badge.className = 'badge';
    g.badge.textContent = yes.length + ' نتيجة فيها الرقم';
    for(i = 0; i < yes.length && i < MAX_SHOW; i++) g.body.appendChild(card(yes[i], false));
    if(maybe.length){
      var d = document.createElement('div'); d.className = 'pnote';
      d.textContent = 'فيه كمان ' + maybe.length + ' نتيجة من غير الرقم (مش متأكدين إنها ليه):';
      g.body.appendChild(d);
      for(i = 0; i < maybe.length && i < 2; i++) g.body.appendChild(card(maybe[i], true));
    }
  } else {
    g.badge.className = 'badge none'; g.badge.textContent = 'مفيش نتايج فيها الرقم';
    var n = document.createElement('div'); n.className = 'pnote';
    n.textContent = 'المنصة دي رجّعت نتايج بس مفيش فيها الرقم نفسه. دي أقربها:';
    g.body.appendChild(n);
    for(i = 0; i < maybe.length && i < 3; i++) g.body.appendChild(card(maybe[i], true));
  }
}

function tally(plat){
  var yes = 0, platWith = 0, k;
  for(k in plat){
    if(!plat[k]) continue;
    var c = 0;
    for(var i = 0; i < plat[k].length; i++) if(plat[k][i].m) c++;
    if(c) platWith++;
    yes += c;
  }
  return { yes: yes, platWith: platWith };
}

function finish(c, plat){
  state.cache[c.local] = { t: new Date().getTime(), p: plat };
  saveCache();
  $('go').disabled = false;
  var t = tally(plat);
  if(t.yes){
    setStatus('خلصنا: ' + t.yes + ' نتيجة فيها الرقم على ' + t.platWith + ' منصة. البحث ده استخدم ' + PLATS.length + ' عمليات بحث.', '');
  } else {
    setStatus('خلصنا: مفيش نتايج مؤكدة للرقم ده في الـ' + PLATS.length + ' منصات. البحث ده استخدم ' + PLATS.length + ' عمليات بحث.', '');
  }
}

function renderCached(c, hit){
  state.run++;
  $('go').disabled = false;
  buildGroups(c);
  for(var i = 0; i < PLATS.length; i++){
    var p = PLATS[i];
    var items = hit.p ? hit.p[p.id] : null;
    fillGroup(p, items, items === null ? 'err' : null);
  }
  var t = tally(hit.p || {});
  setStatus('النتايج دي محفوظة على الموبايل — البحث ده مش بياخد ولا عملية. (' + t.yes + ' نتيجة فيها الرقم)', '');
}

function doSearch(c){
  var hit = state.cache[c.local];
  if(hit && hit.t && (new Date().getTime() - hit.t) < CACHE_TTL && hit.p){ renderCached(c, hit); return; }
  var run = ++state.run;
  state.lastQ = c.local;
  buildGroups(c);
  setStatus('بيدور في ' + PLATS.length + ' منصات… (0/' + PLATS.length + ')', 'load');
  var plat = {};
  for(var i = 0; i < PLATS.length; i++){
    (function(p){
      searchOne(p, c).then(function(items){
        plat[p.id] = items;
      }).catch(function(){
        plat[p.id] = null;
      }).then(function(){
        if(run !== state.run) return;
        state.done++;
        if(plat[p.id] === null) fillGroup(p, [], 'err');
        else fillGroup(p, plat[p.id], null);
        setStatus('بيدور في ' + PLATS.length + ' منصات… (' + state.done + '/' + PLATS.length + ')', 'load');
        if(state.done === PLATS.length) finish(c, plat);
      });
    })(PLATS[i]);
  }
}

/* ---------- number box ---------- */
function renderNumber(){
  var msg = $('numMsg'), c = state.cur;
  if(!c){ msg.className = ''; msg.textContent = ''; return; }
  if(c.valid){ msg.className = ''; msg.textContent = 'الرقم: ' + iso(c.local); return; }
  msg.className = 'warn';
  msg.textContent = 'الرقم مش شكله رقم موبايل مصري (010/011/012/015 و١١ رقم). هدوّر عليه زي ما هو.';
}

function renderRows(){
  var box = $('rows'), c = state.cur;
  clearNode(box);
  $('srcBox').hidden = !c;
  if(!c) return;
  for(var i = 0; i < SOURCES.length; i++){
    var s = SOURCES[i];
    var a = document.createElement('a');
    a.className = 'row';
    a.href = s.url(c);
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    var nm = document.createElement('span'); nm.textContent = s.name;
    var go = document.createElement('span'); go.className = 'go'; go.textContent = '\u2197';
    a.appendChild(nm); a.appendChild(go);
    box.appendChild(a);
  }
}

/* typing never sends anything: it only prepares the number. */
function onInput(){
  var raw = $('num').value;
  var p = parseNumber(raw);
  state.cur = p;
  renderNumber();
  renderRows();
  state.run++;
  state.lastQ = '';
  clearNode($('results'));
  $('go').disabled = false;
  var d = digitsOf(raw);
  if(!d){ setStatus('اكتب رقم الموبايل ودوس «ابحث».', ''); return; }
  if(d.length < 8){ setStatus('كمّل الرقم…', ''); return; }
  setStatus('دوس «ابحث» عشان تجيب النتايج.', '');
}

/* the only thing that sends the number anywhere. */
function runSearch(){
  var raw = $('num').value;
  var p = parseNumber(raw);
  state.cur = p;
  renderNumber();
  renderRows();
  if(!p || digitsOf(raw).length < 8){ setStatus('اكتب رقم الموبايل الأول، وبعدها دوس «ابحث».', ''); return; }
  $('go').disabled = true;
  doSearch(p);
}

function openAll(){
  var m = $('openAllMsg');
  if(!state.cur){ m.style.display = 'block'; m.className = ''; m.textContent = 'اكتب الرقم الأول.'; return; }
  var links = [], i;
  for(i = 0; i < SOURCES.length; i++){
    if(BULK.indexOf(SOURCES[i].name) !== -1) links.push(SOURCES[i].url(state.cur));
  }
  var opened = 0, j, w;
  for(j = 0; j < links.length; j++){
    w = null;
    try{ w = window.open(links[j], '_blank'); }catch(e){ w = null; }
    if(w && !w.closed) opened++;
  }
  m.style.display = 'block';
  if(opened === links.length){
    m.className = 'ok';
    m.textContent = 'فتحت ' + opened + ' تبويبات. اسحب بينهم من فوق.';
  } else if(opened > 0){
    m.className = '';
    m.textContent = 'فتحت ' + opened + ' من ' + links.length + '. المتصفح منع الباقي: من قائمة Chrome اختار «النوافذ المنبثقة» واسمح، وبعدها جرب تاني.';
  } else {
    m.className = '';
    m.textContent = 'المتصفح منع فتح التبويبات. جرب «افتح الكل» تاني واختار «السماح».';
  }
}

function init(){
  loadCache();
  $('num').addEventListener('input', onInput);
  $('num').addEventListener('keydown', function(e){
    if(e.key === 'Enter' || e.keyCode === 13){ e.preventDefault(); runSearch(); }
  });
  $('go').addEventListener('click', runSearch);
  $('openAll').addEventListener('click', openAll);
  $('retry').addEventListener('click', function(){
    var c = state.cur;
    if(!c){ onInput(); return; }
    try{ delete state.cache[c.local]; saveCache(); }catch(e){}
    doSearch(c);
  });
  setStatus('اكتب رقم الموبايل ودوس «ابحث».', '');
}

if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
