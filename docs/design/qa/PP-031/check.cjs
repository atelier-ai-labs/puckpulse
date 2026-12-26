const {chromium} = require('playwright');
const fs=require('fs'),assert=require('assert/strict');
const out='docs/design/qa/PP-031/', base='http://127.0.0.1:4131';
(async()=>{
 const browser=await chromium.launch();
 try {
 for(const width of [390,1440]){
 const touch=width===390;
 const p=await browser.newPage({viewport:{width,height:touch?844:900},hasTouch:touch,serviceWorkers:'block',reducedMotion:'reduce'});
 p.setDefaultTimeout(4500);
 let requests=[],errors=[],longName=false;
 const name='Maximilian Richardson-Montgomery';
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',async r=> {
   const u=new URL(r.request().url());
   if(u.hostname!=='127.0.0.1')return r.abort();
   if(u.port==='8031') requests.push(u.pathname);
   if(longName && u.pathname==='/players/impact'){
     const response=await r.fetch(), data=await response.json();
     data.players.find(x=>x.player_id===1).name=name;
     return r.fulfill({response,json:data});
   }
   return r.continue();
 });
 const btn=name=>p.getByRole('button',{name,exact:typeof name==='string'});
 const press=async el=>{
   await el.waitFor();
   await el.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
   if(touch) await el.tap();
   else {
     await el.focus();await p.keyboard.press('Tab');await p.keyboard.press('Shift+Tab');
     assert(await el.evaluate(e=>document.activeElement===e && e.matches(':focus-visible')));
     await p.keyboard.press('Enter');
   }
 };
 const snap=async(name,sel,fullPage=false)=>{
   await p.evaluate(()=>document.fonts.ready);
   if(sel)await p.locator(sel).first().evaluate(e=>window.scrollTo({top:scrollY+e.getBoundingClientRect().top-75,behavior:'instant'}));
   await p.waitForTimeout(180);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+name);
   await p.screenshot({path:out+width+'-'+name+'.png',fullPage,animations:'disabled'});
 };
 try{
 await p.goto(base+'/players/1');
 const link=p.getByRole('link',{name:/Open Player DNA/});
 await link.waitFor();
 await snap('profile','a[href*="player-impact?"]');
 await press(link);
 await btn(/Show all 7/).waitFor();
 assert.match(await p.locator('.dna-panel').first().innerText(),/Avery Lind/i);
 const sizes=await p.locator('.dna-panel button,.dna-panel summary').evaluateAll(els=>els.map(e=>[e.textContent.slice(0,12),e.offsetWidth,e.offsetHeight]));
 console.log(width,sizes);
 assert(sizes.every(([,w,h])=>w>=44 && h>=44));
 await snap('overview',null,true);
 await press(btn(/Show all 7/));
 assert.equal(await p.locator('.dna-splits li').count(),7);
 await snap('linemates','#dna-views',true);
 await press(btn('Shot map'));
 await p.locator('.dna-rink').waitFor();
 await press(p.getByText(/List every attempt/));
 assert.equal(await p.locator('.dna-table tbody tr').count(),10);
 await snap('shots','#dna-views');
 assert.equal(await p.locator('.dna-rink g[transform="translate(144 112)"]').count(),1);
 await snap('attempts','.dna-table');
 await press(btn('Impact'));
 await p.locator('.dna-view .war-parts').waitFor();
 await snap('impact','#dna-views');
 await press(btn('Career'));
 await p.getByRole('table',{name:'Career by season'}).waitFor();
 assert.equal(await p.locator('.dna-table tbody tr').count(),3);
 await snap('career','#dna-views');
 const checkCard=async label=>{
   await snap(label,'.dna-panel:has(.dna-card)');
   assert(await p.locator('.dna-card').evaluate(e=>e.scrollHeight<=e.clientHeight && e.scrollWidth<=e.clientWidth && e.querySelector('b').getBoundingClientRect().height<28),'card layout '+label);
 };
 await checkCard('card');
 const count=requests.length;
 const [dl]=await Promise.all([p.waitForEvent('download'),press(btn(/Save card as image/))]);
 const file=out+(touch?'card-1080x1350.png':'1440-export.png');
 await dl.saveAs(file);
 const png=fs.readFileSync(file);
 assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
 assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1080,1350]);
 assert.equal(requests.length,count);
 await p.goto(base+'/explore/player-impact?player=2');
 await p.getByText(/validated shift overlap/).waitFor();
 await snap('unavailable','#dna-views');
 await press(btn('Shot map'));
 await p.getByText(/stored shot locations/).waitFor();
 await snap('unavailable-shots','#dna-views');
 console.log(width,requests.filter(x=>x.includes('players')),errors);
 assert.deepEqual(requests.filter(x=>x.endsWith('/dna')),['/players/1/dna','/players/2/dna']);
 assert(!requests.some(x=>x.includes('shot-map')));
 longName=true;
 await p.goto(base+'/explore/player-impact?player=1');
 await p.locator('.dna-card-name').filter({hasText:name}).waitFor();
 await checkCard('long');
 const [longDl]=await Promise.all([p.waitForEvent('download'),press(btn(/Save card as image/))]);
 await longDl.saveAs(out+width+'-long-export.png');
 assert.deepEqual(errors,[]);
 }catch(e){console.error((await p.locator('body').innerText()).slice(-650),errors,requests.slice(-8));throw e}
 finally{await p.close()}
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
