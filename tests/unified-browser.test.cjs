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
  await page.waitForFunction(()=>document.querySelectorAll('#dayPanel .trip-idea').length>0,null,{timeout:15000});
  await page.locator('#itineraryDrawer > summary').click();
  assert.match(await page.locator('#dayPanel').innerText(),/單一整合行程/);
  assert.ok(await page.locator('#dayPanel .trip-meal').count()>0,'Initial Kyoto meals populated');
  assert.match(await page.locator('#dayPanel').innerText(),/營業時間/);
  assert.match(await page.locator('#dayPanel').innerText(),/預約狀態/);
  assert.ok(await page.locator('#dayPanel .dining-description').count()>0);
  await page.evaluate(()=>{
   const used=new Set(mealPlanFor('2026-12-25').slots.find(s=>s.id==='fresh-breakfast').options.map(x=>normalizePlace(x.name)));
   const r=state.restaurants.find(x=>!used.has(normalizePlace(x.name)));
   if(!r)throw Error('Restaurant catalogue missing');
   if(!addRestToMeal(r.id,'2026-12-25|fresh-breakfast'))throw Error('Cannot replan meal');
  });
  await page.locator('#dayPanel [data-meal-select]').first().check();
  let st=await page.evaluate(()=>window.KyotoPlanner.read());
  assert.ok(st.mealChoices['2026-12-25|fresh-breakfast'].selected);
  await page.locator('#dayPanel [data-meal-add]').first().click();
  await page.locator('#editorForm select[name="restaurant"]').selectOption({index:1});
  await page.locator('#editorForm button[type="submit"]').click();
  await page.locator('#dayTabs [data-day="4"]').click();
  assert.ok(await page.locator('#dayPanel .trip-meal').count()>0);
  assert.match(await page.locator('#dayPanel').innerText(),/志野/);
  assert.match(await page.locator('#dayPanel').innerText(),/大原至貴船/);
  await page.evaluate(()=>{location.hash='#insurance'});
  await page.waitForFunction(()=>document.querySelector('#insurancePanel').open);
  await page.locator('[data-editinsurance]').click();
  await page.locator('#editorForm input[name="company"]').fill('TEST INSURER');
  await page.locator('#editorForm input[name="jpy"]').fill('5000');
  await page.locator('#editorForm input[name="twd"]').fill('999');
  await page.locator('#editorForm input[name="policy"]').fill('TEST POLICY');
  await page.locator('#editorForm button[type="submit"]').click();
  const insured=await page.evaluate(()=>({cost:normalizedCost(insuranceRecord()).converted,cloud:window.KyotoPlanner.cloudRead().insurance,rows:ledgerRecords().filter(x=>x.category==='保險').length}));
  assert.equal(insured.cost,999);
  assert.equal(insured.cloud.policy,'TEST POLICY');
  assert.equal(insured.rows,1);
  assert.match(await page.locator('#budgetRows').textContent(),/保險/);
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
  assert.deepEqual(costs.cloudKeys,['dailyTransit','flights','insurance','intercity','schema','stays']);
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
  assert.deepEqual(migration.cloudKeys,['dailyTransit','flights','insurance','intercity','schema','stays']);
  assert.equal(migration.cloudNonTransportLeak,false);
  assert.equal(migration.localTransportLeak,false);
  assert.equal(migration.legacyBackupButton,true);
  for(const width of [320,375,768]){
   await page.setViewportSize({width,height:820});
   const size=await page.evaluate(()=>document.documentElement.scrollWidth);
   assert.ok(size<=width+2,'No horizontal overflow at '+width+'px: '+size);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS unified itinerary browser: meal/idea/logistics colors, on-site expenses, legacy cloud backup and migration, transport-only Firestore schema');
 }finally{await browser.close();await new Promise(ok=>server.close(ok))}
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
