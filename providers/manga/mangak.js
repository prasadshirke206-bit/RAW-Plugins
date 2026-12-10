// MangaK reader provider port for RAW QuickJS.
const API = "https://api.mangak.io";
const SITE = "https://mangak.io";
const UA = "Mozilla/5.0";
const chapterUrls = new Map();
const txt = async (url, headers={}) => {
  const r = await fetch(url,{headers:{"User-Agent":UA,...headers}});
  if(!r.ok) throw new Error("MangaK HTTP "+r.status);
  return await r.text();
};
const json = async url => JSON.parse(await txt(url,{"Accept":"application/json"}));
const docData = html => {
  const d=new DOMParser().parseFromString(html,"text/html");
  const n=d.querySelector("#__NEXT_DATA__");
  if(!n) throw new Error("MangaK Next data missing");
  return JSON.parse(n.textContent||n.innerHTML||"{}");
};
const findKey = (o,keys,depth=0) => {
  if(!o||typeof o!=="object"||depth>7)return null;
  for(const k of keys)if(o[k]&&typeof o[k]==="object")return o[k];
  for(const v of Object.values(o)){const x=findKey(v,keys,depth+1);if(x)return x;}
  return null;
};
export async function search(a={}) {
  const q=String(a.query||"").trim(); if(!q)return [];
  const j=await json(API+"/titles/search?q="+encodeURIComponent(q)+"&page="+(a.page||1)+"&limit=50");
  return (j?.data?.items||j?.items||[]).map(x=>({id:String(x.id||x.slug||""),title:x.name||x.title||"",coverUrl:x.cover||"",description:x.summary||"",mediaType:"MANGA",sourceId:"mangak",slug:x.slug||""})).filter(x=>x.id&&x.title);
}
export async function getDetails(a={}) {
  const id=String(a.id||""); if(!id)throw new Error("MangaK ID missing");
  let slug=String(a.slug||"");
  if(!slug){const hits=await search({query:a.title||id});const h=hits.find(x=>x.title.toLowerCase()===String(a.title||"").toLowerCase())||hits[0];if(!h)throw new Error("MangaK title not found");slug=h.slug;}
  const page=await txt(/^https?:/i.test(slug)?slug:SITE+"/"+slug.replace(/^\//,""));
  const props=docData(page)?.props?.pageProps||{};
  const m=props.initialManga||props.manga||props.data?.manga;if(!m)throw new Error("MangaK manga payload missing");
  const mid=String(m.id||id),cv=Number(m.cv);if(!Number.isFinite(cv))throw new Error("MangaK chapter version missing");
  const ch=await json(API+"/titles/"+encodeURIComponent(mid)+"/chapters?cv="+cv);
  const arr=ch?.data?.chapters||ch?.chapters||ch?.data?.items||[];
  const chapters=arr.map((x,i)=>{const u=String(x.url||x.chapter_url||x.href||x.slug||"");const cid=String(x.id||u);if(cid&&u)chapterUrls.set(cid,u);return {id:cid,title:x.name||x.title||("Chapter "+(x.number||i+1)),number:String(x.chapter_number??x.number??i+1)};}).filter(x=>x.id);
  return {id,title:m.name||a.title||"",description:m.summary||"",coverUrl:m.cover||"",mediaType:"MANGA",sourceId:"mangak",genres:(m.genres||[]).map(x=>typeof x==="string"?x:x.name).filter(Boolean),chapters};
}
export async function getChapterPages(a={}) {
  const id=String(a.chapterId||"");const ref=chapterUrls.get(id)||id;
  if(!/^https?:/i.test(ref))throw new Error("MangaK chapter URL missing; refresh details");
  const html=await txt(ref,{"Referer":SITE+"/"});const p=docData(html)?.props?.pageProps||{};
  const c=findKey(p,["initialChapter","chapterData","chapter"]);if(!c)throw new Error("MangaK chapter data missing");
  const images=c.Images||c.images||c.pages||[];
  const out=images.map(x=>typeof x==="string"?x:(x.url||x.src||x.image||x.path||"")).map(x=>{try{return new URL(x,ref).toString()}catch(_){return ""}}).filter(x=>/^https?:/i.test(x));
  if(!out.length)throw new Error("MangaK pages empty");return [...new Set(out)];
}
