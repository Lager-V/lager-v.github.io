// Einmaliger Umzug Firebase -> Supabase (über fbshim: alte Adressen zeigen danach auf Supabase)
const L="https://lager-52f88-default-rtdb.europe-west1.firebasedatabase.app", D="https://dlrg-lst-default-rtdb.europe-west1.firebasedatabase.app";
const orig=globalThis.fetch;
const jobs=[[D+"/sessions/LST-SIM-STANDARD","lst/sessions/LST-SIM-STANDARD"],[L+"/sanlager/orgl","sanlager/orgl"]];
const src={};for(const [u] of jobs){const r=await orig(u+".json");if(!r.ok)throw new Error(u+" "+r.status);src[u]=await r.json();console.log("gelesen",u.split("/").pop(),(JSON.stringify(src[u]).length/1024).toFixed(0),"KB")}
await import("./fbshim.js");
const rpc=globalThis.__fbrpc;
const v=await rpc("fb_get",{p:"zz_nichtda"});const dep=await rpc("fb_put",{p:"lst/x/y/z/w",val:5});await rpc("fb_put",{p:"lst/x",val:null});
const norm=x=>JSON.stringify(x,(k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.keys(v).sort().reduce((o,k)=>(o[k]=v[k],o),{}):v);
let ok=true;
for(const [u,p] of jobs){
  const d=src[u];
  if(d&&typeof d==="object")for(const k of Object.keys(d)){await rpc("fb_put",{p:p+"/"+k,val:d[k]})}
  const back=await rpc("fb_get",{p});
  const same=norm(back)===norm(d);ok=ok&&same;
  console.log(p,"übertragen, identisch:",same);
  if(!same){const a=norm(back),b=norm(d);let i=0;while(a[i]===b[i])i++;console.log("  Abweichung bei Zeichen",i,"neu:",a.slice(i-40,i+40).replace(/"[^"]{20,}"/g,'"…"'),"alt:",b.slice(i-40,i+40).replace(/"[^"]{20,}"/g,'"…"'))}
}
if(!ok)process.exit(1);
