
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
  return fetch(API, {
    method:'POST',
    headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer ' + KEY },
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
  var t = tally(plat);
  if(t.yes){
    setStatus('خلصنا: ' + t.yes + ' نتيجة فيها الرقم على ' + t.platWith + ' منصة. البحث ده استخدم ' + PLATS.length + ' عمليات بحث.', '');
  } else {
    setStatus('خلصنا: مفيش نتايج مؤكدة للرقم ده في الـ' + PLATS.length + ' منصات. البحث ده استخدم ' + PLATS.length + ' عمليات بحث.', '');
  }
}

function renderCached(c, hit){
  state.run++;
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
