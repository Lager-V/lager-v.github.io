const srcs={lager:"https://lager-52f88-default-rtdb.europe-west1.firebasedatabase.app",lst:"https://dlrg-lst-default-rtdb.europe-west1.firebasedatabase.app"};
const kind=v=>v===null?"null":Array.isArray(v)?"array":typeof v;
for(const [n,u] of Object.entries(srcs)){const t=await (await fetch(u+"/.json")).text();const d=JSON.parse(t);console.log(`== ${n}: ${(t.length/1024).toFixed(0)} KB`);
 for(const [k,v] of Object.entries(d||{})){console.log(` ${k}: ${kind(v)} ${(JSON.stringify(v).length/1024).toFixed(1)} KB`);
  if(v&&typeof v==="object")for(const [k2,v2] of Object.entries(v).slice(0,40)){const s=JSON.stringify(v2)||"";console.log(`   ${k2.length>30?k2.slice(0,8)+"…":k2}: ${kind(v2)} ${(s.length/1024).toFixed(1)} KB${v2&&typeof v2==="object"?" ("+Object.keys(v2).length+" Kinder)":""}`)}}}
