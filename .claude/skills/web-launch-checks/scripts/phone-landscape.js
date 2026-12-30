const {chromium}=require('playwright-core');(async()=>{const b=await chromium.launch({channel:process.env.CHANNEL??'chrome',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
const c=await b.newContext({viewport:{width:812,height:375},isMobile:true,hasTouch:true,deviceScaleFactor:1});
const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message.slice(0,150)));
await p.goto(process.env.BASE+'/');await p.waitForTimeout(1500);
await p.locator('button',{hasText:'Host a party'}).click();await p.waitForURL('**/party/*');
const g=await c.newPage();await g.goto(p.url());await p.bringToFront();
await p.locator('button:enabled',{hasText:'Start for everyone'}).first().dispatchEvent('click');
const box=()=>p.evaluate(()=>{const c=document.querySelector('canvas');const r=c?.getBoundingClientRect();return {canvas:r&&[r.x,r.y,r.width,r.height].map(Math.round),overflow:document.documentElement.scrollWidth-innerWidth,rotate:!!document.body.innerText.match(/Turn your phone sideways/)}});
await p.waitForSelector('canvas');await p.waitForTimeout(1500);await p.screenshot({path:'land0.png'});
for(const q of [g,p]){await q.bringToFront();await q.getByRole('button',{name:"I'm ready"}).click()}
await p.waitForTimeout(15000);console.log('landscape',JSON.stringify(await box()));await p.screenshot({path:'land1.png'});
await p.locator('[aria-label="Show party page"]').click();await p.waitForTimeout(500);console.log('party page shown',JSON.stringify(await box()));await p.screenshot({path:'land2.png'});
await p.locator('[aria-label="Fill screen with game"]').click();await p.waitForTimeout(300);console.log('full again',JSON.stringify(await box()));
await p.setViewportSize({width:375,height:812});await p.waitForTimeout(1000);console.log('portrait',JSON.stringify(await box()));await p.screenshot({path:'port.png'});
await p.setViewportSize({width:812,height:375});await p.waitForTimeout(1500);console.log('turned back',JSON.stringify(await box()));await p.screenshot({path:'land3.png'});
await b.close()})().catch(e=>{console.error(e);process.exit(1)})
