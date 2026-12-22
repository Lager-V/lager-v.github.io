import { chromium } from "playwright";
const b=await chromium.launch();
for(const url of ["https://lager-v.github.io/","https://lst-sim.github.io/orgl-friesland/","https://lst-sim.github.io/"]){
 const pg=await b.newPage();const errs=[],st={};
 pg.on("pageerror",e=>errs.push(String(e).slice(0,120)));
 pg.on("response",r=>{const h=new URL(r.url()).host;if(/supabase|firebase/.test(h)){const k=h.split(".")[0]+" "+r.status();st[k]=(st[k]||0)+1}});
 pg.on("websocket",w=>{st["websocket"]=(st["websocket"]||0)+1});
 await pg.addInitScript(()=>{try{localStorage.setItem("who","Test")}catch(e){}});
 await pg.goto(url+"?nocache="+Date.now(),{waitUntil:"load"});await pg.waitForTimeout(9000);
 console.log(url,"shim:",await pg.evaluate(()=>!!window.__fbshim),"Antworten:",JSON.stringify(st),"Fehler:",JSON.stringify(errs.slice(0,4)));
 await pg.close();}
await b.close();
