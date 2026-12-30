const { chromium } = require('playwright-core');
const G=[{id:'11111111-1111-4111-8111-111111111111',slug:'abyssal-relics',title:'Abyssal Relics',description:'x',thumbnail_url:'',min_players:1,max_players:8,ideal_duration_mins:15,sync_type:'synced_singleplayer',r2_base_url:'/builds/abyssal-relics',build_file_prefix:'Build',ads_mode:'inherit',is_published:true,created_at:new Date().toISOString()}];
const t0=Date.now(), T=()=>((Date.now()-t0)/1e3).toFixed(1)+'s';
(async()=>{
 const b=await chromium.launch({channel:process.env.CHANNEL??'chrome',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
 const c=await b.newContext({viewport:{width:1366,height:800}});
 await c.addInitScript(g=>{ if(!localStorage.getItem('tp_games_v1')||localStorage.getItem('tp_games_v1')=='[]')localStorage.setItem('tp_games_v1',JSON.stringify(g)); window.__ev=[];window.addEventListener('TailoredUnityEvent',e=>window.__ev.push([Math.round(performance.now()),e.detail.type,e.detail.payload?.eventName||'']));},G);
 const open=async(url,l)=>{const p=await c.newPage();p.on('pageerror',e=>console.log(T(),l,'PAGEERROR',e.message.slice(0,160)));p.on('console',m=>{const s=m.text();if(/Session init|Error|abort|Detach|Unload|exception|Initializing Unity/i.test(s))console.log(T(),l,s.slice(0,170).replace(/\n/g,' '))});await p.goto(url);return p};
 const h=await open((process.env.BASE||'http://localhost:3055')+'/','host');await h.waitForTimeout(800);
 await h.click('main button:has-text("Host a party")');await h.waitForURL('**/party/*');
 const g=await open(h.url(),'guest');await g.waitForTimeout(1000);
 console.log(T(),'launch');await h.locator('button',{hasText:'Start for everyone'}).first().dispatchEvent('click');
 for(const p of [h,g])await p.getByRole('button',{name:"I'm ready"}).click();
 for(let i=0;i<11;i++){await h.waitForTimeout(3000);
  const s=await h.evaluate(()=>({ad:!!document.body.innerText.match(/Short ad break/i),load:document.body.innerText.match(/Runtime \((\d+)%/)?.[1],n:__ev.length,last:__ev.slice(-2).map(x=>x.join(':'))})).catch(e=>'blocked');
  console.log(T(),'host',JSON.stringify(s)); if(s.n>4&&!s.ad)break;}
 const cnt=async(p)=>p.evaluate(()=>{const o={};__ev.forEach(e=>{const k=e[1]+'/'+e[2];o[k]=(o[k]||0)+1});return {first:__ev.slice(0,3),o}});
 console.log('host events',JSON.stringify(await cnt(h)));console.log('guest events',JSON.stringify(await cnt(g)));
 await h.screenshot({path:'game-host.png'});await g.screenshot({path:'game-guest.png'});
 console.log(T(),'host ends game');await h.locator('button',{hasText:'Finish and see standings'}).dispatchEvent('click');await h.waitForTimeout(4000);
 for(const [l,p] of [['host',h],['guest',g]])console.log(T(),l,'podium',await p.locator('#standings-title').count(),'canvases left',await p.locator('canvas').count());
 await b.close();
})().catch(e=>{console.error('FAIL',e.message.slice(0,400));process.exit(1)});
