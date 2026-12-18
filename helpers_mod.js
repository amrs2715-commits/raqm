

var API = 'https://api.tavily.com/search';
var KEY = 'tvly-ffl7K-OwLnLeHwb35D2TZnzbTOtQag6BxMLmsisz2SVmGr0y';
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

module.exports={parseNumber,mentions,hostOk,norm,PLATS};
