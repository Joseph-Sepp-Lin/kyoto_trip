'use strict';
// Read-only Sagano seat check for 2026-12-27, Kameoka 13:30 -> Arashiyama.
// No login, individual seat selection, payment or booking cancellation.
const {chromium} = require('playwright');
const PRODUCT='https://ars-saganokanko.triplabo.jp/activity/ja/LINKTIVITY-YRBTL';
const TARGET_DATE='2026-12-27';
async function main(){
 const browser=await chromium.launch({headless:true,channel:'chrome',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:900},locale:'ja-JP'});
 page.setDefaultTimeout(16000);
 let stage='open';
 try {
  await page.goto(PRODUCT,{waitUntil:'domcontentloaded',timeout:45000});
  stage='calendar';
  await page.locator('button[class*="DateTable_dateTableDayButton"]').filter({hasText:/^27$/}).first().click();
  stage='direction';
  await page.locator('button[class*="PlanPicker_planPicker"]').filter({hasText:'亀岡駅　→　嵯峨駅／嵐山駅'}).first().click();
  stage='passenger';
  const adult=page.locator('input[type="number"]').first();
  await adult.locator('xpath=..').locator('button').last().click();
  stage='seat-system';
  await page.getByRole('button',{name:'予約手続きへ',exact:true}).click();
  stage='boarding';
  await page.getByText('乗車駅を選択してください',{exact:true}).first().click();
  await page.getByRole('button',{name:'トロッコ亀岡',exact:true}).click();
  stage='destination';
  await page.getByText('降車駅を選択してください',{exact:true}).first().click();
  // Official rules permit Kameoka -> Saga ticket holders to alight early at Arashiyama.
  // The full route exposes the train and seat list in the current booking UI.
  await page.getByRole('button',{name:'トロッコ嵯峨',exact:true}).click();
  stage='train-10';
  await page.getByText('13:30',{exact:true}).first().click();
  await page.getByRole('button',{name:'次へ',exact:true}).click();
  stage='car-5';
  await page.getByRole('button',{name:'5号車',exact:true}).click();
  stage='read-seats';
  const seats=await page.locator('button[class*="_seatInner_"]').evaluateAll(nodes=>nodes.map(n=>({letter:(n.textContent||'').trim(),available:!n.disabled})));
  if(seats.length!==60)throw new Error('Unexpected seat count: '+seats.length);
  const rows=[];
  for(let i=0;i<15;i++){
   const group=seats.slice(i*4,(i+1)*4);
   if(group.map(x=>x.letter).join('')!=='ABCD')throw new Error('Unexpected seat order at '+(15-i));
   const row=15-i;
   rows.push({row,A:group[0].available,B:group[1].available,C:group[2].available,D:group[3].available});
  }
  const evenA=rows.filter(x=>x.row%2===0&&x.A).map(x=>x.row+'A').sort((a,b)=>parseInt(a)-parseInt(b));
  const oddA=rows.filter(x=>x.row%2===1&&x.A).map(x=>x.row+'A').sort((a,b)=>parseInt(a)-parseInt(b));
  console.log('SAGANO_MONITOR_RESULT '+JSON.stringify({status:evenA.length?'AVAILABLE':'NONE',checkedAt:new Date().toISOString(),date:TARGET_DATE,train:'嵯峨野10号',departure:'トロッコ亀岡 13:30',ticketDestination:'トロッコ嵯峨',intendedAlight:'トロッコ嵐山',car:5,adult:1,evenA,oddA,source:'official-interactive-seat-map',rowCount:rows.length}));
 }catch(error){
  console.error('SAGANO_MONITOR_ERROR '+JSON.stringify({status:'ERROR',checkedAt:new Date().toISOString(),stage,message:String(error.message||error).slice(0,280)}));
  process.exitCode=1;
 }finally{await browser.close()}
}
main().catch(e=>{console.error('SAGANO_MONITOR_ERROR '+JSON.stringify({status:'ERROR',message:String(e.message||e).slice(0,280)}));process.exitCode=1});
