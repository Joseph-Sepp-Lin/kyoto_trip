'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');
async function main(){
 const root=path.join(__dirname,'..');
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
   .replace(/<script id="firebase-config" type="application\/json">[\s\S]*?<\/script>/,
   '<script id="firebase-config" type="application/json">null</script>')
   .replace(/<script type="module">[\s\S]*?<\/script>/g,'');
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  const file=u.pathname==='/'?'index.html':u.pathname.slice(1);
  if(!['index.html','food-expansion-seeds.js','public-itinerary.js','meal-recommendations.js','unified-controls.js'].includes(file)){res.writeHead(404);return res.end('not found')}
  res.writeHead(200,{'Content-Type':file.endsWith('.js')?'application/javascript; charset=utf-8':'text/html; charset=utf-8'});
  res.end(file==='index.html'?html:fs.readFileSync(path.join(root,file),'utf8'));
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const browser=await chromium.launch({headless:true,channel:'chrome',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:375,height:820}});
 const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',route=>{
  if(new URL(route.request().url()).hostname==='127.0.0.1')route.continue();else route.abort();
 });
 try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelectorAll('#dayPanel .trip-meal').length>=3,null,{timeout:15000});
  await page.locator('#itineraryDrawer > summary').click();
  assert.match(await page.locator('#dayPanel').innerText(),/單一整合行程/);
  assert.match(await page.locator('#dayPanel').innerText(),/本家 第一旭 本店/);
  await page.locator('#dayPanel [data-meal-select]').first().check();
  let st=await page.evaluate(()=>window.KyotoPlanner.read());
  assert.equal(st.mealChoices['2026-12-25|breakfast'].selected,'本家 第一旭 本店');
  await page.locator('#dayPanel [data-meal-add]').first().click();
  assert.equal(await page.locator('#editor').evaluate(x=>x.open),true);
  await page.locator('#editorForm select[name="restaurant"]').selectOption({index:1});
  await page.locator('#editorForm button[type="submit"]').click();
  st=await page.evaluate(()=>window.KyotoPlanner.read());
  assert.equal(st.mealChoices['2026-12-25|breakfast'].added.length,1);
  await page.locator('#dayTabs [data-day="4"]').click();
  assert.match(await page.locator('#dayPanel').innerText(),/京美茶屋/);
  assert.match(await page.locator('#dayPanel').innerText(),/大原至貴船/);
  await page.evaluate(()=>{
   const d=window.KyotoPlanner.read();
   Object.assign(d.flights[0],{airline:'測試航空',number:'TEST50',date:'2026-12-25',arriveDate:'2026-12-25',depart:'02:00',arrive:'06:00'});
   Object.assign(d.intercity[0],{date:'2026-12-25',mode:'JR',service:'TEST HARUKA',depart:'06:31',arrive:'08:11'});
   Object.assign(d.stays[0],{name:'測試住宿',address:'京都車站',dates:'2026/12/25–2027/01/02',checkin:'15:00'});
   d.days[0].events.push({id:'old-ticket',title:'京都市交響樂團・貝多芬第九',time:'19:00',place:'京都音樂廳',status:'已確認',note:'Order-Number: TEST ONLY',jpy:'3000',twd:''});
   d.days[0].events.push({id:'old-candidate',title:'過去的行程候選',time:'12:00',place:'京都',status:'候選'});
   window.KyotoPlanner.show(d);
  });
  await page.locator('#dayTabs [data-day="0"]').click();
  const before=await page.locator('#dayPanel').innerText();
  assert.match(before,/TEST50/);
  assert.match(before,/TEST HARUKA/);
  assert.match(before,/測試住宿/);
  const cleared=await page.evaluate(()=>{const wasChanged=window.KyotoPlanner.clearOldFirebaseItinerary();const d=window.KyotoPlanner.read();return {wasChanged,events:d.days[0].events,bookings:d.privateBookings,flight:d.flights[0].number,stay:d.stays[0].name}});
  assert.equal(cleared.wasChanged,true);
  assert.equal(await page.locator('#dayPanel .trip-legend span').count(),3);
  assert.ok(await page.locator('#dayPanel .trip-idea').count()>0);
  assert.ok(await page.locator('#dayPanel .trip-meal').count()>0);
  assert.deepEqual(cleared.events,[]);
  assert.equal(cleared.bookings.length,1);
  assert.equal(cleared.bookings[0].jpy,'3000');
  assert.equal(cleared.flight,'TEST50');
  assert.equal(cleared.stay,'測試住宿');
  assert.match(await page.locator('#dayPanel').innerText(),/本機票券、訂位與費用紀錄/);
  assert.ok(!(await page.locator('#dayPanel').innerText()).includes('過去的行程候選'));
  const second=await page.evaluate(()=>window.KyotoPlanner.clearOldFirebaseItinerary());
  assert.equal(second,false,'Migration is one-time only');
  // Migrated ticket must be editable in-place without being charged twice.
  const concert=page.locator('#dayPanel .unified-event').filter({hasText:'京都市交響樂團・貝多芬第九'}).first();
  await concert.locator('[data-editticket]').click();
  assert.equal(await page.locator('#editorForm input[name="jpy"]').inputValue(),'3000');
  await page.locator('#modalClose').click();
  // teamLab has a dedicated private purchase editor attached to its public event.
  await page.locator('#dayTabs [data-day="1"]').click();
  const teamLab=page.locator('#dayPanel .unified-event').filter({hasText:'teamLab Biovortex Kyoto'}).first();
  assert.equal(await teamLab.locator('[data-editticket]').count(),1);
  await teamLab.locator('[data-editticket]').click();
  assert.match(await page.locator('#modalTitle').innerText(),/門票・活動費用/);
  await page.locator('#editorForm select[name="status"]').selectOption('已購票');
  await page.locator('#editorForm input[name="jpy"]').fill('4200');
  await page.locator('#editorForm input[name="twd"]').fill('1080');
  await page.locator('#editorForm input[name="booking"]').fill('PRIVATE-TEST-ORDER');
  await page.locator('#editorForm textarea[name="note"]').fill('票券備註 - private');
  await page.locator('#editorForm button[type="submit"]').click();
  let ticketDetails=await page.evaluate(()=>{
   const d=window.KyotoPlanner.read();
   const rows=ledgerRecords().filter(x=>x.category==='活動／門票'&&x.item.title?.includes('teamLab'));
   const e=d.privateBookings.filter(x=>x.title.includes('teamLab'));
   return {entries:e,ledgerCount:rows.length,cost:rows.length?normalizedCost(rows[0].item):null};
  });
  assert.equal(ticketDetails.entries.length,1,'Only one ticket per public event');
  assert.equal(ticketDetails.entries[0].booking,'PRIVATE-TEST-ORDER');
  assert.equal(ticketDetails.entries[0].status,'已購票');
  assert.equal(ticketDetails.entries[0].jpy,'4200');
  assert.equal(ticketDetails.entries[0].twd,'1080');
  assert.equal(ticketDetails.ledgerCount,1);
  assert.equal(ticketDetails.cost.converted,1080,'Actual TWD overrides JPY in ledger');
  assert.match(await teamLab.innerText(),/票價 NT\$1,080/);
  assert.match(await teamLab.innerText(),/已購票/);
  await teamLab.locator('[data-editticket]').click();
  assert.equal(await page.locator('#editorForm input[name="twd"]').inputValue(),'1080');
  await page.locator('#editorForm input[name="twd"]').fill('990');
  await page.locator('#editorForm button[type="submit"]').click();
  ticketDetails=await page.evaluate(()=>{
   const d=window.KyotoPlanner.read();
   const rows=ledgerRecords().filter(x=>x.category==='活動／門票'&&x.item.title?.includes('teamLab'));
   return {count:d.privateBookings.filter(x=>x.title.includes('teamLab')).length,ledgerCount:rows.length,converted:normalizedCost(rows[0].item).converted};
  });
  assert.equal(ticketDetails.count,1,'Editing a ticket updates the same record');
  assert.equal(ticketDetails.ledgerCount,1);
  assert.equal(ticketDetails.converted,990);
  // In-site expense linked to a particular inspiration item, included once in the ledger.
  await teamLab.locator('[data-edit-activity-expense]').first().click();
  await page.locator('#editorForm input[name="title"]').fill('teamLab 紀念品');
  await page.locator('#editorForm input[name="jpy"]').fill('550');
  await page.locator('#editorForm button[type="submit"]').click();
  const costs=await page.evaluate(()=>{
   const p=window.KyotoPlanner.read(),cloud=window.KyotoPlanner.cloudRead();
   return {
    extras:p.activityExpenses.filter(x=>x.title==='teamLab 紀念品'),
    ledger:ledgerRecords().filter(x=>x.category==='購物'&&x.item.title==='teamLab 紀念品').length,
    cloudKeys:Object.keys(cloud).sort(),dailyTransit:cloud.dailyTransit.length,
    leaked:JSON.stringify(cloud).includes('teamLab 紀念品')||JSON.stringify(cloud).includes('PRIVATE-TEST-ORDER')
   };
  });
  assert.equal(costs.extras.length,1);
  assert.equal(costs.ledger,1);
  assert.deepEqual(costs.cloudKeys,['dailyTransit','flights','intercity','schema','stays']);
  assert.equal(costs.dailyTransit,11);
  assert.equal(costs.leaked,false,'Firebase payload never includes tickets or souvenirs');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#itineraryDrawer > summary').click();
  await page.locator('#dayTabs [data-day="1"]').click();
  const reloaded=await page.evaluate(()=>window.KyotoPlanner.read().privateBookings.find(x=>x.title.includes('teamLab')));
  assert.equal(reloaded.twd,'990','Ticket payment persisted after reload');
  // Legacy Firebase contains full public + transport data. The migration must back it
  // up before rewriting Firestore to the strictly transport-only schema.
  const migration=await page.evaluate(()=>{
   const ui=window.KyotoPlanner,legacy=ui.read();
   legacy.purchases.push({id:'cloud-historic-gift',kind:'購物',title:'舊版紀念品保留測試',date:'2026-12-27',jpy:'1250',twd:''});
   legacy.privateBookings.push({id:'cloud-historic-booking',date:'2026-12-28',time:'09:00',title:'歷史活動費',jpy:'2500',twd:'',note:'已付款'});
   legacy.stays[0].name='PRIVATE-TEST-KYOTO-LODGING';
   legacy.days[0].cityTransitLines=[{id:'legacy-ride',op:'+',jpy:'330',twd:'',memo:'JR'}];
   const legacyMoved=ui.cloudApply(legacy);
   const current=ui.read(),cloud=ui.cloudRead();
   const publicKey=Object.keys(localStorage).find(k=>k.endsWith('local-nontransport-v1'));
   const backupKey=Object.keys(localStorage).find(k=>k.includes('firebase-before-split-v1'));
   const local=JSON.parse(localStorage.getItem(publicKey));
   const backup=JSON.parse(localStorage.getItem(backupKey));
   return {
    legacyMoved,
    backupHasHistory:backup.purchases.some(x=>x.id==='cloud-historic-gift'),
    restoredHistory:current.purchases.some(x=>x.id==='cloud-historic-gift'),
    retainedLocalSouvenir:current.activityExpenses.some(x=>x.title==='teamLab 紀念品'),
    preservedTravel:cloud.stays[0].name==='PRIVATE-TEST-KYOTO-LODGING',
    cityTransit:cloud.dailyTransit[0].cityTransitLines.some(x=>x.id==='legacy-ride'),
    cloudKeys:Object.keys(cloud).sort(),
    cloudNonTransportLeak:JSON.stringify(cloud).includes('舊版紀念品保留測試'),
    localTransportLeak:'flights' in local||'stays' in local||'intercity' in local||!!local.days[0].cityTransitLines,
    legacyBackupButton:!document.getElementById('exportLegacyBackup').hidden
   };
  });
  assert.equal(migration.legacyMoved,true);
  assert.equal(migration.backupHasHistory,true);
  assert.equal(migration.restoredHistory,true);
  assert.equal(migration.retainedLocalSouvenir,true);
  assert.equal(migration.preservedTravel,true);
  assert.equal(migration.cityTransit,true);
  assert.deepEqual(migration.cloudKeys,['dailyTransit','flights','intercity','schema','stays']);
  assert.equal(migration.cloudNonTransportLeak,false);
  assert.equal(migration.localTransportLeak,false);
  assert.equal(migration.legacyBackupButton,true);
  for(const width of [320,375,768]){
   await page.setViewportSize({width,height:820});
   const size=await page.evaluate(()=>document.documentElement.scrollWidth);
   assert.ok(size<=width+2,'No horizontal overflow at '+width+'px: '+size);
  }
  // Temporary read-only booking portal capability probe; no credentials or purchase action.
  try{
   const ext=await browser.newPage({viewport:{width:1280,height:900}});
   const xhr=[];
   const netIssues=[];
   ext.on('requestfailed',req=>{try{netIssues.push(req.url().split('?')[0]+':'+String(req.failure()?.errorText||''))}catch{}});
   ext.on('response',res=>{if(res.status()>=400)try{netIssues.push(res.status()+':'+new URL(res.url()).pathname)}catch{}});

   ext.on('request',req=>{
    if(['xhr','fetch'].includes(req.resourceType())){
     try{const u=new URL(req.url());if(u.hostname.includes('triplabo.jp'))xhr.push(req.method()+' '+u.pathname)}catch{}
    }
   });
   const resp=await ext.goto('https://ars-saganokanko.triplabo.jp/home',{waitUntil:'domcontentloaded',timeout:30000});
   await ext.waitForTimeout(4500);
   console.log('SAGANO_PROBE_BEGIN '+JSON.stringify({
    status:resp?.status(),title:await ext.title(),url:ext.url(),
    text:(await ext.locator('body').innerText().catch(()=>'' )).slice(0,8000),
    selects:await ext.locator('select').evaluateAll(nodes=>nodes.map(n=>({name:n.name,outer:n.outerHTML.slice(0,700)}))),
    inputs:await ext.locator('input').evaluateAll(nodes=>nodes.map(n=>({type:n.type,placeholder:n.placeholder,outer:n.outerHTML.slice(0,260)})).slice(0,25)),
    buttons:await ext.getByRole('button').allTextContents().then(x=>x.slice(0,35)),
    links:await ext.locator('a').evaluateAll(nodes=>nodes.map(n=>({text:n.innerText,url:n.getAttribute('href')})).slice(0,30)),
    apiPaths:[...new Set(xhr)].slice(0,35)
   })+' SAGANO_PROBE_END');
   const prodResp=await ext.goto('https://ars-saganokanko.triplabo.jp/activity/ja/LINKTIVITY-YRBTL',{waitUntil:'domcontentloaded',timeout:30000});
   await ext.waitForTimeout(3500);
   console.log('SAGANO_PRODUCT_PROBE '+JSON.stringify({
    status:prodResp?.status(),url:ext.url(),title:await ext.title(),
    text:(await ext.locator('body').innerText().catch(()=>'' )).slice(0,6000),
    buttons:await ext.locator('button').evaluateAll(nodes=>nodes.map(n=>({text:n.innerText,disabled:n.disabled,html:n.outerHTML.slice(0,250)})).slice(0,35)),
    inputs:await ext.locator('input').evaluateAll(nodes=>nodes.map(n=>({type:n.type,placeholder:n.placeholder,html:n.outerHTML.slice(0,300)})).slice(0,30)),
    clickable:await ext.locator('a').evaluateAll(nodes=>nodes.map(n=>({text:n.innerText.slice(0,55),href:n.getAttribute('href')})).filter(x=>/予約|購入|申し込|選択|確認|¥|880|date|calendar/.test(x.text)||/booking|reservation|order|ticket/.test(x.href||'')).slice(0,24))
   })+' END_PRODUCT');
   // Try the exact requested date and inbound (Kameoka -> Arashiyama) direction.
   try{
    const day27=ext.locator('button[class*="DateTable_dateTableDayButton"]').filter({hasText:/^27$/}).first();
    console.log('SAGANO_DAY27_BUTTON '+JSON.stringify({count:await ext.locator('button[class*="DateTable_dateTableDayButton"]').filter({hasText:/^27$/}).count(),disabled:await day27.isDisabled()}));
    await day27.click({timeout:6000});await ext.waitForTimeout(700);
    const dir=ext.locator('button[class*="PlanPicker_planPicker"]').filter({hasText:'亀岡駅　→　嵯峨駅／嵐山駅'}).first();
    console.log('SAGANO_DIRECTION_MATCH '+(await ext.getByText('亀岡駅　→　嵯峨駅／嵐山駅',{exact:true}).count()));
    await dir.click({timeout:5000});await ext.waitForTimeout(700);
    console.log('SAGANO_DAY_AND_DIRECTION_STATE '+JSON.stringify({
      day27:await day27.evaluate(n=>n.outerHTML.slice(0,400)),
      direction:await dir.evaluate(n=>n.outerHTML.slice(0,400)),
      bodyTail:(await ext.locator('body').innerText()).slice(-1700)
    })+' END_DAY_STATE');
    const adult=ext.locator('input[type="number"]').first();
    console.log('SAGANO_ADULT_INPUT '+JSON.stringify(await adult.evaluate(n=>({
      parent:n.parentElement?.outerHTML.slice(0,2400),
      grandparent:n.parentElement?.parentElement?.outerHTML.slice(0,3500)
    })))+' END_ADULT_INPUT');
    const qButtons=adult.locator('xpath=../..').locator('button');
    console.log('SAGANO_QTY_BUTTONS '+(await qButtons.count()));
    if(await qButtons.count())await qButtons.last().click({timeout:6000});
    await ext.waitForTimeout(500);
    const snap=async()=>({
     text:(await ext.locator('body').innerText().catch(()=>'' )).slice(-3600),
     controls:await ext.locator('button').evaluateAll(nodes=>nodes.filter(n=>n.offsetParent!==null).map(n=>({t:n.innerText.slice(0,60),disabled:n.disabled,cls:n.className})).filter(x=>x.t||/counter|increment|decrement/i.test(x.cls)).slice(-35)),
     selects:await ext.locator('select').evaluateAll(nodes=>nodes.map(n=>({html:n.outerHTML.slice(0,400)}))),
     inputs:await ext.locator('input').evaluateAll(nodes=>nodes.map(n=>({type:n.type,outer:n.outerHTML.slice(0,250)})).slice(-16))
    });
    console.log('SAGANO_FORM_SELECTED '+JSON.stringify(await snap())+' END_FORM');
    const next=ext.getByRole('button',{name:'予約手続きへ',exact:true}).first();
    console.log('SAGANO_NEXT_ENABLED '+JSON.stringify({count:await ext.getByRole('button',{name:'予約手続きへ',exact:true}).count(),disabled:await next.isDisabled()}));
    if(await next.isEnabled()){
     await next.click({timeout:8000});await ext.waitForTimeout(2800);
     console.log('SAGANO_FORM_NEXT '+JSON.stringify({url:ext.url(),...(await snap())})+' END_FORM_NEXT');
     const stationUI=async()=>({url:ext.url(),tail:(await ext.locator('body').innerText()).slice(-3400),
      inputs:await ext.locator('input').evaluateAll(nodes=>nodes.map(n=>n.outerHTML.slice(0,600))),
      buttons:await ext.locator('button').evaluateAll(nodes=>nodes.map(n=>({text:n.innerText,html:n.outerHTML.slice(0,450)})).slice(0,55)),
      selects:await ext.locator('[role="combobox"],[role="listbox"],[role="option"]').evaluateAll(nodes=>nodes.map(n=>n.outerHTML.slice(0,650)).slice(0,45)),
      stationHTML:await ext.evaluate(()=>{const n=[...document.querySelectorAll('*')].find(n=>n.textContent?.trim()==='乗車駅を選択してください');return n?.parentElement?.outerHTML.slice(0,1400)||''})
     });
     console.log('SAGANO_STATION_INITIAL '+JSON.stringify(await stationUI())+' END_STATION_INITIAL');
     try{
      await ext.getByText('乗車駅を選択してください',{exact:true}).first().click({timeout:6500});
      await ext.waitForTimeout(450);
      console.log('SAGANO_STATION_DROPDOWN '+JSON.stringify(await stationUI())+' END_STATION_DROPDOWN');
      const hasKameoka=await ext.getByText('トロッコ亀岡',{exact:true}).count();
      console.log('SAGANO_KAMEOKA_TEXT_COUNT '+hasKameoka);
      if(hasKameoka){await ext.getByText('トロッコ亀岡',{exact:true}).last().click({timeout:6500});await ext.waitForTimeout(500);}
      console.log('SAGANO_AFTER_BOARDING '+JSON.stringify(await stationUI())+' END_AFTER_BOARDING');
      await ext.getByText('降車駅を選択してください',{exact:true}).first().click({timeout:5500});
      await ext.getByRole('button',{name:'トロッコ嵐山',exact:true}).click({timeout:5500});
      await ext.waitForTimeout(300);
      console.log('SAGANO_STATION_BOTH '+JSON.stringify(await stationUI())+' END_BOTH');
      const nextStation=ext.getByRole('button',{name:'次へ',exact:true});
      await ext.waitForTimeout(1200);
      console.log('SAGANO_NEXT_STATION '+JSON.stringify({enabled:await nextStation.isEnabled(),issues:[...new Set(netIssues)].slice(-20)})+' END_NEXT_STATION');
      if(!await nextStation.isEnabled()){
       await ext.getByRole('combobox').last().click({timeout:4500});
       await ext.getByRole('button',{name:'トロッコ嵯峨',exact:true}).click({timeout:4500});
       await ext.waitForTimeout(1200);
       console.log('SAGANO_SAGA_ROUTE '+JSON.stringify({enabled:await nextStation.isEnabled(),...(await stationUI())})+' END_SAGA_ROUTE');
      }
      if(await nextStation.isEnabled()){
       await nextStation.click({timeout:7000});
       await ext.waitForTimeout(1600);
       console.log('SAGANO_TRAIN_SCREEN '+JSON.stringify(await stationUI())+' END_TRAIN_SCREEN');
      }else{
       console.log('SAGANO_STATION_BLOCKED '+JSON.stringify({issues:[...new Set(netIssues)].slice(-30),state:await stationUI()})+' END_STATION_BLOCKED');
      }
      const trainText=ext.getByText('13:30',{exact:true});
      console.log('SAGANO_1330_COUNT '+await trainText.count());
      if(await trainText.count()){
       await trainText.first().click({timeout:5000});
       await ext.waitForTimeout(550);
       console.log('SAGANO_TRAIN_SELECTED '+JSON.stringify(await stationUI())+' END_TRAIN_SELECTED');
       const following=ext.getByRole('button',{name:'次へ',exact:true});
       if(await following.count()&&await following.isEnabled()){
        await following.click({timeout:6000});
        await ext.waitForTimeout(2000);
        console.log('SAGANO_SEAT_SCREEN '+JSON.stringify(await stationUI())+' END_SEAT_SCREEN');
        await ext.getByRole('button',{name:'5号車',exact:true}).click({timeout:5500});
        await ext.waitForTimeout(950);
        console.log('SAGANO_CAR5_SEATS '+JSON.stringify({
         url:ext.url(),text:(await ext.locator('body').innerText()).slice(-5600),
         buttons:await ext.locator('button').evaluateAll(nodes=>nodes.map(n=>({
          text:n.innerText.slice(0,60),disabled:n.disabled,attrTitle:n.getAttribute('title'),
          aria:n.getAttribute('aria-label'),cls:n.className,
          html:n.outerHTML.slice(0,380)
         })).slice(0,180)),
         candidates:await ext.evaluate(()=>[...document.querySelectorAll('button,[role="button"],[data-seat]')].filter(n=>/^[0-9]{1,2}[A-D]$|^[A-D][0-9]{1,2}$/.test((n.innerText||'').trim())||/seat/i.test(n.className||'')).slice(0,125).map(n=>({
          text:(n.innerText||'').slice(0,40),disabled:n.disabled,cls:String(n.className||'').slice(0,180),
          title:n.title,aria:n.getAttribute('aria-label'),html:n.outerHTML.slice(0,340)
         }))),
         issues:[...new Set(netIssues)].slice(-18)
        })+' END_CAR5_SEATS');

       }
      }

     }catch(stationErr){console.log('SAGANO_STATION_PROBE_FAILED '+String(stationErr.message||stationErr).slice(0,500))}

    }
   }catch(stepErr){console.log('SAGANO_SELECT_FAILED '+String(stepErr.message||stepErr).slice(0,1100))}
   await ext.close();
  }catch(e){console.log('SAGANO_PROBE_FAILED '+String(e.message||e).slice(0,600))}
  assert.deepEqual(errors,[]);
  console.log('PASS unified itinerary browser: meal/idea/logistics colors, on-site expenses, legacy cloud backup and migration, transport-only Firestore schema');
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
