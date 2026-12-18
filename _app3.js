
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

function onInput(){
  var raw = $('num').value;
  var p = parseNumber(raw);
  state.cur = p;
  renderNumber();
  renderRows();
  if(state.timer){ clearTimeout(state.timer); state.timer = null; }
  var d = digitsOf(raw);
  if(!d){
    state.run++;
    clearNode($('results'));
    setStatus('اكتب رقم الموبايل والنتايج هتظهر هنا، منصة منصة.', '');
    return;
  }
  if(d.length < 8){
    state.run++;
    clearNode($('results'));
    setStatus('كمّل الرقم…', '');
    return;
  }
  if(!p) return;
  if(p.local === state.lastQ && $('results').firstChild) return;
  setStatus('بيدور…', 'load');
  state.timer = setTimeout(function(){ doSearch(p); }, 700);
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
  $('openAll').addEventListener('click', openAll);
  $('retry').addEventListener('click', function(){
    var c = state.cur;
    if(!c){ onInput(); return; }
    try{ delete state.cache[c.local]; saveCache(); }catch(e){}
    doSearch(c);
  });
  setStatus('اكتب رقم الموبايل والنتايج هتظهر هنا، منصة منصة.', '');
}

if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();

})();
</script>
</body>
</html>
