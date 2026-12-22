const u="https://dlrg-lst-default-rtdb.europe-west1.firebasedatabase.app";
let r=await fetch(u+"/sessions.json");console.log("voll:",r.status,(await r.text()).slice(0,200));
const ids=Object.keys(await (await fetch(u+"/sessions.json?shallow=true")).json());
let tot=0;const sz=[];const keys={};
for(let i=0;i<ids.length;i+=20){await Promise.all(ids.slice(i,i+20).map(async id=>{const t=await (await fetch(u+"/sessions/"+encodeURIComponent(id)+".json")).text();tot+=t.length;let d=null;try{d=JSON.parse(t)}catch(e){};const ks=d&&typeof d==="object"?Object.keys(d):[];ks.forEach(k=>keys[k]=(keys[k]||0)+1);
 let ts=0;JSON.stringify(d,(k,v)=>{if(typeof v==="number"&&v>1.7e12&&v<1.9e12&&v>ts)ts=v;return v});sz.push([id.length>14?id.slice(0,6)+"…":id,t.length,ts,ks.join(",").slice(0,80)])}))}
console.log("Sitzungen",ids.length,"gesamt",(tot/1048576).toFixed(1),"MB");
console.log("Unterschlüssel:",JSON.stringify(keys));
sz.sort((a,b)=>b[1]-a[1]);for(const s of sz.slice(0,25))console.log(s[0],(s[1]/1024).toFixed(0)+"KB",s[2]?new Date(s[2]).toISOString().slice(0,10):"-",s[3]);
const now=Date.now();for(const d of [7,30,90,365]){const f=sz.filter(s=>s[2]>now-d*864e5);console.log(`aktiv letzte ${d} Tage: ${f.length}, ${(f.reduce((a,s)=>a+s[1],0)/1048576).toFixed(1)} MB`)}
const nots=sz.filter(s=>!s[2]);console.log("ohne Zeitstempel:",nots.length,(nots.reduce((a,s)=>a+s[1],0)/1024).toFixed(0)+"KB",nots.slice(0,10).map(s=>s[0]+":"+s[3]).join(" | "));
