// Measures idle churn in a party, then the cost of one Unity event.
const { chromium } = require('playwright-core');
(async()=>{
 const b=await chromium.launch({channel:process.env.CHANNEL??'chrome',headless:true});
 const c=await b.newContext({viewport:{width:1366,height:800}});
 await c.addInitScript(()=>{ window.__w=0;window.__r=0;window.__b=0;
  const s=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){window.__w++;return s.call(this,k,v)};
  const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){window.__r++;return g.call(this,k)};
  const p=BroadcastChannel.prototype.postMessage;BroadcastChannel.prototype.postMessage=function(m){window.__b++;return p.call(this,m)};
 });
 const errs=[];
 const h=await c.newPage(); h.on('pageerror',e=>errs.push('host '+e.message)); h.on('console',m=>m.type()=='error'&&errs.push('host '+m.text().slice(0,200)));
 await h.goto((process.env.BASE||'http://localhost:3055')+'/'); await h.waitForTimeout(1500);
 console.log('first visit home text:',(await h.innerText('main')).match(/No Unity WebGL Games in Catalog|Showing \d+ of \d+/)?.[0]);
 await h.click('text=Create Party & Generate'); await h.waitForURL('**/party/*'); await h.waitForTimeout(1500);
 const sample=async(p,l,ms=4000)=>{const a=await p.evaluate(()=>[__w,__r,__b]);await p.waitForTimeout(ms);const z=await p.evaluate(()=>[__w,__r,__b]);console.log(l,'per second: writes',(z[0]-a[0])/ms*1e3,'reads',(z[1]-a[1])/ms*1e3,'broadcasts',(z[2]-a[2])/ms*1e3)};
 await sample(h,'host alone idle');
 const g=await c.newPage(); g.on('pageerror',e=>errs.push('guest '+e.message));
 await g.goto(h.url()); await g.waitForTimeout(2000);
 await sample(h,'host, 1 guest idle'); await sample(g,'guest idle');
 // latency of main thread
 const lag=await h.evaluate(async()=>{let m=0;for(let i=0;i<40;i++){const t=performance.now();await new Promise(r=>setTimeout(r,20));m=Math.max(m,performance.now()-t-20)}return m});
 console.log('host max timer lag ms',lag.toFixed(0));
 console.log('guest sees Standings button:',await g.locator('text=Standings').count());
 if(await g.locator('button',{hasText:'Standings'}).count())await g.locator('button',{hasText:'Standings'}).dispatchEvent('click');
 await h.waitForTimeout(1500);
 console.log('host now shows leaderboard after guest click:',await h.locator('text=Team Building Standings').count());
 await g.close(); await h.waitForTimeout(1500);
 console.log('roster after guest left:',(await h.innerText('body')).match(/PARTY ROSTER \(.*?\)/i)?.[0]);
 console.log('errors',[...new Set(errs)].slice(0,8));
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
