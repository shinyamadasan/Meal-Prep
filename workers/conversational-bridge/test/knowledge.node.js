import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMcpRequest } from '../src/mcp.js';
import { encodeRequestRecord } from '../src/firestore.js';
import { buildRequestRecord } from '../src/operations/requests.js';
import { resetAccessTokenCache } from '../src/auth.js';
import { MCP_ISSUER, MCP_RESOURCE, MCP_SCOPE, MCP_WRITE_SCOPE } from '../src/mcpAuth.js';
import { createFakeFirestore } from './support/fakeFirestore.js';
import { testEnv } from './support/fixtures.js';

const NOW = 1_800_000_000;
function context() { return { auth: { token: 'synthetic', audience: MCP_RESOURCE, expiresAt: NOW + 300,
  scope: [MCP_SCOPE, MCP_WRITE_SCOPE], userId: 'test-owner-subject', clientId: 'https://chatgpt.com/oauth/client.json' },
  props: { ownerSubject: 'test-owner-subject', issuer: MCP_ISSUER, resource: MCP_RESOURCE, notBefore: NOW - 1 } }; }
function call(i, name, args) { return { jsonrpc: '2.0', id: i, method: 'tools/call', params: { name, ...(args ? { arguments: args } : {}) } }; }
async function run(fake, calls, ctx = context(), overrides = {}) {
  resetAccessTokenCache();
  const urls = [];
  const response = await handleMcpRequest(new Request('https://localhost/mcp', { method: 'POST', headers: {
    Host: 'localhost', Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json'
  }, body: JSON.stringify(calls) }), testEnv(), { nowSeconds: NOW, now: () => NOW * 1000,
    fetchImpl: async (url, init) => { urls.push(String(url)); assert.ok(urls.length <= 50, 'Free external fetch budget exceeded'); return fake.fetch(url, init); }, ...overrides }, ctx);
  const text = await response.text();
  const messages = text.startsWith('data:') || text.includes('\ndata:') ? text.split(/\r?\n/).filter(line => line.startsWith('data: ')).flatMap(line => JSON.parse(line.slice(6))) : JSON.parse(text);
  return { urls, messages: Array.isArray(messages) ? messages : [messages] };
}

function fixture() { return createFakeFirestore({ fields: { version:7,
 recipes:Array.from({length:77},(_,i)=>({id:'recipe-'+String(i).padStart(2,'0'),name:'Synthetic rice '+i,ingredients:[{name:'Rice',quantity:1,unit:'cup'}],instructions:'Cook carefully. '.repeat(350),equipment:[i%2?'air-fryer':'stovetop'],effort:'low',activeTime:i%3?null:5,provenance:{label:'Unknown saved adaptation'}})),
 flavors:Array.from({length:12},(_,i)=>({id:'flavor-'+i,name:'Synthetic sauce '+i,ingredients:[{name:'Salt'}],instructions:'Mix.',activeTime:2})),
 preparedFlavors:[{id:'orphan',flavorId:'missing',portionsRemaining:2}],
 groceryList:[{id:'grocery',name:'Rice',quantity:1,unit:'cup',plannedNeed:{quantity:2,unit:'cups'}}],
 pantry:[{id:'rice',name:'Rice',staple:true,stockLevel:'full',inStock:true}],
 privateSentinel:'NEVER_EXPOSE', mealConsumptions:[{secret:'LEDGER_SENTINEL'}], padding:'x'.repeat(450000)
 } }); }
function data(message) { assert.ok(!message.result.isError,JSON.stringify(message)); return message.result.structuredContent; }
test('early actual SDK capacity: max8192B repeated/distinct/mixed reads; near-limit synthetic document, full responses consumed',async()=>{
 const fake=fixture(); assert.ok(Buffer.byteLength(JSON.stringify(fake.store.fields))>850000);
 for (const mode of ['repeated','distinct','mixed']) {
  const calls=[];
  for(let i=0;i<100;i++) {
   const name=mode==='mixed'?['get_recipes','get_flavors','get_shopping_list','get_inventory'][i%4]:'get_recipes';
   const args=name==='get_recipes'?{id:'recipe-'+String(mode==='repeated'?0:i%77).padStart(2,'0')}:{};
   const next=call(i,name,args);
   if(Buffer.byteLength(JSON.stringify([...calls,next]))>8192) break;
   calls.push(next);
  }
  let body=JSON.stringify(calls); body+=' '.repeat(8192-Buffer.byteLength(body));
  // run accepts parsed calls, so use a harmless JSONRPC extension to reach the exact boundary.
  const deficit=8192-Buffer.byteLength(JSON.stringify(calls));
  if(deficit>=2) calls[0].id='x'.repeat(deficit-1);
  assert.equal(Buffer.byteLength(JSON.stringify(calls)),8192);
  const result=await run(fake,calls);
  assert.equal(result.messages.length,calls.length);
  for(const message of result.messages) { data(message); assert.ok(Buffer.byteLength(JSON.stringify(message))<=65536); }
  assert.ok(result.urls.length <= (mode==='mixed'?5:2));
  assert.ok(!JSON.stringify(result.messages).includes('NEVER_EXPOSE'));
  assert.ok(!JSON.stringify(result.messages).includes('LEDGER_SENTINEL'));
  assert.equal(fake.counters.commits,0);
  console.log(mode,{calls:calls.length,fetches:result.urls.length,responseBytes:Buffer.byteLength(JSON.stringify(result.messages))});
 }
});
test('fixed masks, pages, unchanged-version cursor rejection and separate stock view',async()=>{
 const fake=fixture(); const first=await run(fake,[call(1,'get_recipes')]);
 const page=data(first.messages[0]); assert.equal(page.items.length,10); assert.ok(page.nextCursor);
 assert.deepEqual(new URL(first.urls.find(u=>u.includes('/documents/users/'))).searchParams.getAll('mask.fieldPaths'),['recipes','version']);
 const second=data((await run(fake,[call(2,'get_recipes',{cursor:page.nextCursor})])).messages[0]);
 assert.equal(second.items[0].id,'recipe-10');
 fake.store.updateTime='different';
 assert.equal((await run(fake,[call(3,'get_recipes',{cursor:page.nextCursor})])).messages[0].result.content[0].text,'stale_cursor');
 const stock=data((await run(fake,[call(4,'get_flavors',{stockOnly:true})])).messages[0]); assert.equal(stock.items[0].missingLibrary,true);
 const orphan=data((await run(fake,[call(5,'get_flavors',{id:'orphan',stockOnly:true})])).messages[0]); assert.equal(orphan.items[0].id,'orphan');
});
test('oversize record refuses explicitly; invalid and unauthorized perform zero IO',async()=>{
 const fake=fixture(); fake.store.fields.recipes[0].instructions='x'.repeat(70000);
 assert.equal((await run(fake,[call(1,'get_recipes',{id:'recipe-00'})])).messages[0].result.content[0].text,'record_too_large');
 assert.equal((await run(fake,[call(1,'get_recipes',{limit:21})])).urls.length,0);
 const ctx=context();ctx.auth.scope=[];
 assert.equal((await run(fake,[call(1,'get_recipes')],ctx)).urls.length,0);
});


test('six owner-question data transcripts use actual SDK and synthetic culinary facts, without server ranking',async()=>{
 const fake=fixture();
 const recipe=fake.store.fields.recipes[0];
 Object.assign(recipe,{name:'Synthetic air fryer rice cakes',equipment:['air-fryer'],effort:'very-low',activeTime:4,nutritionPerServing:{protein:12},baseServings:2,currentServings:4,sourceSite:'Synthetic kitchen',original:'Original saved label',adaptation:'Unknown saved label'});
 Object.assign(fake.store.fields.flavors[0],{worksWith:['chicken','tofu'],preparationStyle:'freezer-friendly',tags:['bright']});
 fake.store.fields.preparedFlavors.push({id:'stock',flavorId:'flavor-0',portionsInitial:4,portionsRemaining:2,storage:'fridge',preparedAt:'2027-01-15'});
 fake.store.fields.groceryList.push({id:'manual',name:'Garlic',userSet:true,checked:false,quantity:1,unit:'head',suggested:true});
 const scenarios=[
  ['What can I cook with this appliance and effort?', 'get_recipes',{equipment:'air-fryer',effort:'very-low'}],
  ['Which saved recipes use this ingredient?', 'get_recipes',{query:'Rice',limit:20}],
  ['How do I cook the chosen original or adapted recipe?', 'get_recipes',{id:'recipe-00'}],
  ['Which flavors work with my cooked protein?', 'get_flavors',{query:'tofu'}],
  ['What prepared flavor portions do I actually have?', 'get_flavors',{stockOnly:true}],
  ['What is on my shopping list and what is already present?', 'get_shopping_list',{}]
 ];
 for(const [question,tool,args] of scenarios) {
  const reply=await run(fake,[call(1,tool,args)]), payload=data(reply.messages[0]);
  assert.ok(payload.items.length,question);assert.equal(fake.counters.commits,0);assert.equal(fake.requests.size,0);
  console.log('SDK acceptance',JSON.stringify({question,request:{tool,args},response:payload}));
 }
 const detail=data((await run(fake,[call(1,'get_recipes',{id:'recipe-00'})])).messages[0]).items[0];
 assert.equal(detail.activeTime,4);assert.equal(detail.adaptation,'Unknown saved label'); assert.equal(detail.nutritionPerServing.protein,12);
 const shop=data((await run(fake,[call(1,'get_shopping_list')])).messages[0]).items;
 assert.equal(shop.find(r=>r.id==='grocery').amount.quantity,3);
 assert.equal(shop.find(r=>r.id==='manual').selected,false);
});

test('each capability uses exactly its fixed mask; no ledger or write transport and no cross-request cache',async()=>{
 const fake=fixture();
 const expected={get_recipes:['recipes','version'],get_flavors:['flavors','preparedFlavors','version'],get_shopping_list:['groceryList','pantry','version'],get_inventory:['pantry','cookedMeals','mealConsumptions','deletions','version']};
 for(const [tool,mask] of Object.entries(expected)) {
  const calls=[call(1,tool),call(2,tool)];
  const before=JSON.stringify(fake.store);
  for(let i=0;i<2;i++) {
   const result=await run(fake,calls);result.messages.forEach(data);
   const urls=result.urls.filter(u=>u.includes('/documents/'));
   assert.equal(urls.length,1);assert.deepEqual(new URL(urls[0]).searchParams.getAll('mask.fieldPaths'),mask);
   assert.ok(!urls.some(u=>u.includes('mcpRequests')));
  }
  assert.equal(JSON.stringify(fake.store),before); assert.equal(fake.counters.commits,0); assert.equal(fake.requests.size,0);
 }
});
test('projection cache separates normalized query/detail/page arguments and cursors bind parameters, day and position',async()=>{
 const fake=fixture();
 const messages=(await run(fake,[call(1,'get_recipes',{id:'recipe-00'}),call(2,'get_recipes',{id:'recipe-01'}),call(3,'get_recipes',{query:'missing'})])).messages;
 assert.equal(data(messages.find(message=>message.id===1)).items[0].id,'recipe-00');assert.equal(data(messages.find(message=>message.id===2)).items[0].id,'recipe-01');assert.equal(data(messages.find(message=>message.id===3)).items.length,0);
 const first=data((await run(fake,[call(1,'get_recipes')])).messages[0]);
 assert.equal((await run(fake,[call(1,'get_recipes',{query:'Rice',cursor:first.nextCursor})])).messages[0].result.content[0].text,'stale_cursor');
 const cursor=JSON.parse(atob(first.nextCursor));cursor.position++;
 assert.equal((await run(fake,[call(1,'get_recipes',{cursor:btoa(JSON.stringify(cursor))})])).messages[0].result.content[0].text,'invalid_cursor');
});
test('declared active time stays null while app estimate remains separate; whole detail includes stored culinary data only',async()=>{
 const fake=fixture(); const row=fake.store.fields.recipes[1];
 Object.assign(row,{basePrepTime:0,baseCookTime:12,privateAccount:'NEVER_EXPOSE',image:'BINARY_SENTINEL',baseIngredients:[{name:'Rice',baseQuantity:2,unit:'cups'}]});
 const output=(await run(fake,[call(1,'get_recipes',{id:row.id})])).messages[0];const saved=data(output).items[0];
 assert.equal(saved.activeTime,null);assert.equal(saved.appActiveMinutesEstimate,12);assert.equal(saved.prepMinutes,0);
 assert.deepEqual(saved.baseIngredients,row.baseIngredients);assert.equal(saved.instructions,row.instructions);
 assert.ok(!JSON.stringify(output).includes('NEVER_EXPOSE'));assert.ok(!JSON.stringify(output).includes('BINARY_SENTINEL'));
});
test('malformed and duplicate records fail closed, numeric/string collision explicit, no mutation',async()=>{
 for(const recipes of [[{id:'same',name:'a'},{id:'same',name:'b'}],[{id:1},{id:'1'}],{},[null]]) {
  const fake=fixture();fake.store.fields.recipes=recipes;
  const result=await run(fake,[call(1,'get_recipes')]);assert.equal(result.messages[0].result.isError,true);assert.equal(fake.counters.commits,0);
 }
});
test('invalid capability filters and exclusive detail reject before token or database IO',async()=>{
 for(const [tool,args] of [['get_recipes',{stockOnly:true}],['get_shopping_list',{equipment:'oven'}],['get_recipes',{id:'a',query:'b'}],['get_flavors',{limit:0}],['get_shopping_list',{unexpected:true}]])
  assert.equal((await run(fixture(),[call(1,tool,args)])).urls.length,0);
});

test('review: unknown and legacy times preserve recorded facts, including genuine zero',async()=>{
 for(const [fields,prep,cook,total] of [[{},null,null,null],[{basePrepTime:null,prepTime:5,baseCookTime:'',cookTime:12},5,12,17],[{basePrepTime:0,baseCookTime:0},0,0,0],[{basePrepTime:-1,baseCookTime:4},null,4,null]]) {
  const fake=fixture();Object.assign(fake.store.fields.recipes[0],fields);
  const saved=data((await run(fake,[call(1,'get_recipes',{id:'recipe-00'})])).messages[0]).items[0];
  assert.equal(saved.prepMinutes,prep);assert.equal(saved.cookMinutes,cook);assert.equal(saved.totalMinutes,total);
  assert.equal(saved.activeTime,5);assert.equal(saved.appActiveMinutesEstimate,5);
 }
 const fake=fixture();fake.store.fields.recipes[1].activeTime=null;
 const missing=data((await run(fake,[call(1,'get_recipes',{id:'recipe-01'})])).messages[0]).items[0];
 assert.equal(missing.appActiveMinutesEstimate,null);
});

test('review: saved storage guidance, adaptation notes and shopping reasons survive detail',async()=>{
 const fake=fixture();fake.store.fields.recipes[0].storageNotes='Recorded refrigerator guidance.';
 Object.assign(fake.store.fields.flavors[0],{storageNotes:'Recorded freezer guidance.',adaptationNotes:'Saved adaptation label.'});
 fake.store.fields.groceryList[0].suggestedReason='Low stock';
 for(const [tool,id,key,value] of [['get_recipes','recipe-00','storageNotes','Recorded refrigerator guidance.'],['get_flavors','flavor-0','storageNotes','Recorded freezer guidance.'],['get_flavors','flavor-0','adaptationNotes','Saved adaptation label.'],['get_shopping_list','grocery','suggestedReason','Low stock']])
  assert.equal(data((await run(fake,[call(1,tool,{id})])).messages[0]).items[0][key],value);
});

test('review: adaptive pages retain whole records, traverse once and never skip an oversized next record',async()=>{
 const fake=fixture();fake.store.fields.recipes=Array.from({length:4},(_,i)=>({id:'r'+i,name:'Recipe '+i,sourceSite:'米"'.repeat(1400),ingredients:[]}));
 const seen=[];let cursor;
 do {
  const reply=(await run(fake,[call(1,'get_recipes',cursor?{cursor}:{})])).messages[0];const page=data(reply);
  assert.ok(page.items.length>0 && page.items.length<4);assert.ok(Buffer.byteLength(JSON.stringify(reply))<=32768);
  seen.push(...page.items.map(r=>r.id));cursor=page.nextCursor;assert.ok(seen.length<=4);
 }while(cursor);
 assert.deepEqual(seen,['r0','r1','r2','r3']);
 fake.store.fields.recipes=[{id:'a',name:'Small',ingredients:[]},{id:'b',name:'Large',sourceSite:'x'.repeat(40000),ingredients:[]}];
 const first=data((await run(fake,[call(1,'get_recipes')])).messages[0]);assert.deepEqual(first.items.map(r=>r.id),['a']);assert.ok(first.nextCursor);
 assert.equal((await run(fake,[call(1,'get_recipes',{cursor:first.nextCursor})])).messages[0].result.content[0].text,'record_too_large');
 assert.equal(fake.counters.commits,0);assert.equal(fake.requests.size,0);
});

test('review: shopping amount and planned need never expose raw source objects',async()=>{
 const sentinel='SYNTHETIC_PRIVATE_SENTINEL';
 for(const fields of [{quantity:1,unit:'kg'},{plannedNeed:{quantity:2,unit:'g',privateAccount:sentinel}},{quantity:1,unit:'kg',plannedNeed:{quantity:2,unit:'g',privateAccount:sentinel}},{quantity:1,unit:'kg',plannedNeed:{quantity:2,unit:'kg',privateAccount:sentinel}}]) {
  const fake=fixture();fake.store.fields.groceryList=[{id:'row',name:'Rice',privateAccount:sentinel,...fields}];
  const reply=(await run(fake,[call(1,'get_shopping_list')])).messages[0];const row=data(reply).items[0];
  assert.deepEqual(Object.keys(row.amount).sort(),['quantity','unit']);assert.ok(!JSON.stringify(reply).includes(sentinel));
  assert.equal(fake.counters.commits,0);assert.equal(fake.requests.size,0);
 }
});

test('review: derived evidence is bounded and explicitly complete while all1000matchinglots remain counted',async()=>{
 const fake=fixture();fake.store.fields.pantry=Array.from({length:1000},(_,i)=>({id:'lot-'+i,name:'Rice',quantity:100,unit:'g',storage:'counter',staple:true,stockLevel:'low',inStock:true}));
 for(const args of [{},{limit:1},{id:'grocery'}]) {
  const reply=(await run(fake,[call(1,'get_shopping_list',args)])).messages[0];const row=data(reply).items[0];
  assert.equal(row.availableMatchCount,1000);assert.equal(row.restockEvidenceCount,1000);assert.equal(row.restockCount,1000);
  assert.equal(row.availableMatchesComplete,false);assert.equal(row.restockEvidenceComplete,false);assert.equal(row.restockComplete,false);
  assert.equal(row.restockSummary.low,1000);assert.equal(row.restockSummary.staples,1000);
  assert.ok(row.availableMatches.length<=5 && row.restockEvidence.length<=5 && row.restock.length<=5);
  assert.ok(Buffer.byteLength(JSON.stringify(reply))<=32768);assert.equal(fake.counters.commits,0);assert.equal(fake.requests.size,0);
 }
});

test('all six owner questions have cross-tool authoritative data transcripts, with reasoning left to ChatGPT',async()=>{
 const fake=fixture();fake.store.fields.recipes=[
  {id:'air',name:'Synthetic chicken',baseIngredients:[{name:'Chicken Breast',baseQuantity:200,unit:'g'}],baseServings:2,activeTime:4,basePrepTime:4,baseCookTime:20,equipment:['air-fryer'],instructions:'Synthetic recorded air-fryer method.'},
  {id:'rice',name:'Synthetic rice',baseIngredients:[{name:'Rice',baseQuantity:1,unit:'cup'}],baseServings:2,activeTime:2,basePrepTime:2,baseCookTime:30,equipment:['rice-cooker'],instructions:'Synthetic recorded rice-cooker method.'}
 ];
 fake.store.fields.pantry.push({id:'chicken',name:'Chicken Breast',foodType:'raw-poultry',storage:'fridge',purchaseDate:'2027-01-14',quantity:500,unit:'g'});
 Object.assign(fake.store.fields.flavors[0],{worksWith:['chicken','tofu'],storageNotes:'Synthetic recorded guidance.'});
 Object.assign(fake.store.fields.groceryList[0],{fromStaple:true,suggested:true,suggestedReason:'low_stock'});
 fake.store.fields.pantry[0].stockLevel='low';
 const calls=[call(1,'get_inventory'),call(2,'get_recipes'),call(3,'get_flavors',{id:'flavor-0'}),call(4,'get_shopping_list'),call(5,'get_recipes',{id:'air'})];
 const replies=(await run(fake,calls)).messages;const byId=new Map(replies.map(r=>[r.id,data(r)]));
 const inventory=byId.get(1),recipes=byId.get(2),flavor=byId.get(3).items[0],shop=byId.get(4).items[0],detail=byId.get(5).items[0];
 const chicken=inventory.items.find(p=>p.ingredientId==='chicken');assert.equal(chicken.safety.usable,true);assert.equal(chicken.safety.status,'use-soon');
 assert.deepEqual(recipes.items.map(r=>r.activeTime),[4,2]);assert.deepEqual(recipes.items.flatMap(r=>r.equipment),['air-fryer','rice-cooker']);
 assert.equal(detail.instructions,'Synthetic recorded air-fryer method.');assert.deepEqual(flavor.worksWith,['chicken','tofu']);assert.equal(shop.restockSummary.low,1);
 const transcripts=[
  {question:'What can I cook with my available ingredients?',tools:[calls[0],calls[1]],facts:{inventory:inventory.items.map(p=>({id:p.ingredientId,name:p.name,safety:p.safety})),recipes:recipes.items.map(r=>({id:r.id,ingredients:r.ingredients}))}},
  {question:'Which existing recipes require the least hands-on effort?',tools:[calls[1]],facts:recipes.items.map(r=>({id:r.id,activeTime:r.activeTime,totalMinutes:r.totalMinutes}))},
  {question:'What should I cook before ingredients expire?',tools:[calls[0],calls[1]],facts:{inventory:chicken,recipeIngredients:recipes.items.map(r=>({id:r.id,ingredients:r.ingredients}))}},
  {question:'Which sauces can I use across multiple meals?',tools:[calls[2]],facts:{id:flavor.id,worksWith:flavor.worksWith,storageNotes:flavor.storageNotes,preparedStock:flavor.preparedStock}},
  {question:'What should I buy without committing to a weekly meal plan?',tools:[calls[0],calls[3]],facts:{row:shop,coverage:shop.coverage}},
  {question:'How can I prepare several meals efficiently using different appliances?',tools:[calls[1],calls[4]],facts:{recipes:recipes.items.map(r=>({id:r.id,equipment:r.equipment,activeTime:r.activeTime,totalMinutes:r.totalMinutes})),detail:{id:detail.id,instructions:detail.instructions}}}
 ];
 for(const transcript of transcripts) console.log('OWNER DATA TRANSCRIPT',JSON.stringify(transcript));
 assert.equal(fake.counters.commits,0);assert.equal(fake.requests.size,0);assert.ok([...byId.values()].every(r=>r.revision===7));
});

test('review: malformed shopping source shapes are rejected before coercion or raw output',async()=>{
 const sentinel={privateAccount:'SYNTHETIC_PRIVATE_SENTINEL'};
 for(const bad of [{quantity:sentinel,plannedNeed:{quantity:2,unit:'kg'}},{unit:sentinel},{plannedNeed:{quantity:sentinel,unit:'kg'}},{custom:sentinel},{sources:[sentinel]},{suggestedReason:sentinel}]) {
  const fake=fixture();fake.store.fields.groceryList=[{id:'bad',name:'Rice',quantity:1,unit:'kg',...bad}];
  const reply=(await run(fake,[call(1,'get_shopping_list')])).messages[0];
  assert.equal(reply.result.isError,true);assert.ok(!JSON.stringify(reply).includes('SYNTHETIC_PRIVATE_SENTINEL'));
  assert.equal(fake.counters.commits,0);assert.equal(fake.requests.size,0);
 }
});
