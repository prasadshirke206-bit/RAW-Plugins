var cheerio=require('cheerio'),API='https://api.novelbuddy.me',SITE='https://novelbuddy.me',UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36';
function enc(v){return encodeURIComponent(String(v==null?'':v));}
async function api(path){var u=/^https:/i.test(path)?path:API+(path.charAt(0)==='/'?path:'/'+path),x=new URL(u);if(x.protocol!=='https:'||x.hostname!=='api.novelbuddy.me')throw Error('NovelBuddy API host rejected');var r=await fetch(u,{headers:{'User-Agent':UA,'Referer':SITE+'/','Accept':'application/json'}}),t=await r.text();if(!r.ok)throw Error('NovelBuddy HTTP '+r.status);if(t.length>8388608)throw Error('NovelBuddy response too large');var j=JSON.parse(t);if(j.success===false)throw Error(j.message||'NovelBuddy request failed');return Object.prototype.hasOwnProperty.call(j,'data')?j.data:j;}
function item(x){if(!x||typeof x!=='object')return null;var id=String(x.id!=null?x.id:x.slug||'').trim(),title=String(x.name||'').trim();if(!id||!title)return null;return {id:id,title:title,coverUrl:String(x.cover||''),description:String(x.summary||''),mediaType:'novel',status:String(x.status||'')};}
async function search(q){var path='/titles/search?page=1&limit=24&sort=views'+(String(q||'').trim()?'&q='+enc(String(q).trim()):''),d=await api(path),rows=d&&(d.items||d.results)||[];return (Array.isArray(rows)?rows:[]).map(item).filter(Boolean);}
async function titleDetail(id){var clean=String(id||'').trim();if(!clean)throw Error('NovelBuddy title ID missing');var candidates=['/titles/'+enc(clean.replace(/^\/titles\//,''))];var m=/(?:\/titles\/)?([A-Za-z0-9]+)(?:-[^/]+)?/.exec(clean);if(m&&m[1]!==clean)candidates.push('/titles/'+enc(m[1]));var slug=clean.split('/').filter(Boolean).pop().toLowerCase().replace(/[^a-z0-9-]/g,'');if(slug)candidates.push('/titles/by-slug/'+enc(slug)+'?include=details');for(var i=0;i<candidates.length;i++){try{var d=await api(candidates[i]),x=d&&(d.title||d);if(x&&(x.id!=null||x.slug||x.name))return x;}catch(_){}}throw Error('NovelBuddy title details unavailable');}
async function details(p){var d=await titleDetail(p.id),id=String(d.id!=null?d.id:d.slug||'').trim();if(!id)throw Error('NovelBuddy title ID missing in details');var c=await api('/titles/'+enc(id.split('-')[0])+'/chapters?limit=500'),list=c&&(c.chapters||c.items)||[];var chapters=(Array.isArray(list)?list:[]).map(function(x,i){var cid=String(x&&x.id!=null?x.id:'').trim();if(!cid)return null;var full=cid.indexOf('/')>=0?cid.replace(/^\/+/, ''):'titles/'+id.split('-')[0]+'/chapters/'+cid;return {id:full[˜[ÙNßB˜\Ş[˜È[˜İ[ÛˆÚ\\ÛÛ[

^İ˜\ˆYTİš[™Ê˜Ú\\’Y	ÉÊKš[J
Kœ™\XÙJ×—ÊËË	ÉÊNÚYŠZY
]›İÈ\œ›ÜŠ	Ó›İ™[YHÚ\\ˆQZ\ÜÚ[™ÉÊNİ˜\ˆX]ØZ]\JYš[™^ÙŠ	İ]\ËÉÊOOOLÉËÉÊÚY‰Ëİ]\ËÉÊÚY
KÚY	‰Š˜Ú\\Ÿ
NÚYŠXÚXÚ˜ÛÛ[
]›İÈ\œ›ÜŠ	Ó›İ™[YHÚ\\ˆÛÛ[[˜]˜Z[X›IÊNİ˜\ˆ^XÛX[ŠÚ˜ÛÛ[
NÚYŠ]^
]›İÈ\œ›ÜŠ	Ó›İ™[YHÚ\\ˆÛÛ[[\IÊNÜ™]\›ˆİ]N”İš[™ÊÚ›˜[Y_	ĞÚ\\‰ÊKÛÛ[^NßB˜\Ş[˜È[˜İ[Ûˆ\Ü]Ú™XY\ŠK
^Ü\ßNÚYŠOOOIÜÙX\˜Ú	ÊkzÛ«Çš­Èiªç«Ê'ÚuëZŠ[+zÛ«×­j)l¦'Úr©µêÂ¢{^ÚŞ¶êçr©µêÂ¢{^Úm†º0ºè­IäŒ'iËb¢y¨vé^{h®ÛŠÊZµÈQy§^­Ø¬¥«\…šuê