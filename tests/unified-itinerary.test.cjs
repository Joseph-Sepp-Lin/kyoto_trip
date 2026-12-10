'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
const inline=[...index.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.equal(inline.length,1,'Exactly one classic inline app script');
new vm.Script(inline[0],{filename:'index.inline.js'});
for(const file of ['food-expansion-seeds.js','public-itinerary.js','meal-recommendations.js','unified-controls.js'])
 new vm.Script(fs.readFileSync(path.join(root,file),'utf8'),{filename:file});
const sandbox={window:{}};
for(const file of ['public-itinerary.js','meal-recommendations.js'])
 vm.runInNewContext(fs.readFileSync(path.join(root,file),'utf8'),sandbox,{filename:file});
const plans=sandbox.window.KyotoPublicItinerary20261108;
const meals=sandbox.window.KyotoMealRecommendations20261109;
assert.equal(plans.length,11,'December 25 through January 4');
assert.equal(meals.length,10,'Planning slots December 25 through January 3');
for(const day of meals){
 assert.ok(plans.some(p=>p.date===day.date),'Meals belong to a trip date');
 assert.equal(new Set(day.slots.map(s=>s.id)).size,day.slots.length,'Unique meal slot ids');
 assert.ok(day.slots.every(s=>s.time&&s.title&&Array.isArray(s.options)),'Valid meal slots');
 assert.ok(day.slots.every(s=>day.date<'2027-01-02'?s.options.length>0:s.options.length===0),'Kyoto populated; Osaka not yet planned');
}
const all=meals.flatMap(d=>d.slots.flatMap(s=>s.options.map(x=>x.name)));
const details=sandbox.window.KyotoDiningDetails20261210;
assert.ok(details.length>=45,'Dining catalogue populated');
assert.equal(new Set(details.map(x=>x.id)).size,details.length,'Unique catalogue IDs');
assert.ok(all.length>=details.length-5,'Daily options populated');
for(const r of details){assert.ok(r.googleUrl&&r.tabelogUrl&&r.hours&&r.reservationStatus&&r.dish&&r.description.length>=170&&/^https:\/\/tabelog\.com\/kyoto\/A\d+\/A\d+\/\d+\/$/.test(r.tabelogUrl)&&!r.tabelogSearchOnly,'Complete dining fields: '+r.name);}
assert.equal(new Set(details.map(x=>x.description)).size,details.length,'Every restaurant has its own introduction');
assert.ok(details.every(x=>x.payment&&x.paymentSource&&x.paymentSource.includes('Tabelog')),'All restaurant payment methods have a source');
assert.ok(details.every(x=>!x.verification),'No repeated generic verification message in dining data');
assert.ok(index.includes('#dayPanel .meal-option{min-width:0;overflow-wrap:anywhere;flex-direction:column;align-items:stretch}'),'Dining cards use a vertical layout with sufficient selector specificity');
assert.ok(!index.includes('esc(r.verification)'),'No repeated verification message rendered');
assert.equal(details.find(x=>x.name.includes('いまり')).reservationStatus,'已預約');
for(const day of meals)for(const slot of day.slots)for(const option of slot.options){const detail=details.find(r=>r.id===option.id);assert.ok(detail,'Option has matching catalogue entry');for(const key of ['googleUrl','tabelogUrl','hours','reservationStatus','dish','description'])assert.equal(option[key],detail[key],'Daily and catalogue metadata match: '+option.name+' '+key);}
assert.equal(details.find(x=>x.name.includes('茶房 半兵衛')).reservationStatus,'已預約');
const ohara=meals.find(d=>d.date==='2026-12-29');
assert.ok(ohara.slots.some(s=>s.id==='fresh-lunch'&&s.options[0].name.includes('志野')));
const onTime=plans.find(d=>d.date==='2026-12-29');
assert.ok(onTime.events.some(e=>e.title.includes('大原至貴船')&&e.time.includes('12:20')));
for(const src of ['food-expansion-seeds.js','public-itinerary.js','meal-recommendations.js','unified-controls.js'])
 assert.ok(index.includes('<script src="'+src+'"></script>')||index.includes('<script src="'+src+'?'),'Script linked: '+src);
assert.ok(index.includes('function clearOldFirebaseItinerary()'));
assert.ok(index.includes('function cloudReadOnly()'));
assert.ok(index.includes('schema:cloudSchema'));
assert.ok(index.includes('dailyTransit:state.days.map'));
assert.ok(index.includes('function storePublicLocal()'));
assert.ok(index.includes('function cloudApplyPayload(data)'));
assert.ok(!index.includes('const payload=UI.read()'));
assert.ok(index.includes('靈感抽屜'));
assert.ok(index.includes('為什麼推薦'));
assert.ok(index.includes('data-edit-activity-expense='));
assert.ok(index.includes('data-editsource='));
assert.ok(index.includes('data-meal-select='));
assert.ok(index.includes('🚆 交通住宿'));
assert.ok(index.includes('state.privateBookings'));
assert.ok(!index.includes('公開行程由 GitHub 直接更新；私人加排行程'));
console.log('PASS: JS parses; 11 trip dates; 8 populated Kyoto meal days; 2 blank Osaka days; integrated travel; one-time Firebase migration wired');
