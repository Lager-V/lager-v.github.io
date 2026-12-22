const srcs={lager:"https://lager-52f88-default-rtdb.europe-west1.firebasedatabase.app",lst:"https://dlrg-lst-default-rtdb.europe-west1.firebasedatabase.app"};
const kind=v=>v===null?"null":Array.isArray(v)?"array":typeof v;
for(const [n,u] of Object.entries(srcs)){
 for(const p of ["","sanlager","sessions","config","orgl"]){
  const r=await fetch(u+"/"+p+".json?shallow=true");const t=await r.text();
  console.log(`== ${n} /${p}: HTTP ${r.status} ${t.length<300?t.replace(/"[^"]{25,}"/g,'"…"'):(t.length/1024).toFixed(0)+" KB, "+Object.keys(JSON.parse(t)).length+" Schlüssel"}`);}
 for(const p of ["sanlager","sessions"]){const r=await fetch(u+"/"+p+".json");const t=await r.text();if(!r.ok||t==="null")continue;const d=JSON.parse(t);
  console.log(`-- ${n}/${p}: ${(t.length/1024).toFixed(0)} KB`);
  for(const [k,v] of Object.entries(d).slice(0,60)){const s=JSON.stringify(v);console.log(`   ${k}: ${kind(v)} ${(s.length/1024).toFixed(1)} KB${v&&typeof v==="object"?" ("+Object.keys(v).length+")":""}`)}}
}
