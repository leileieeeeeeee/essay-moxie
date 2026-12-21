import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {esc} from '../ui/charts.js';
import {applyRecord,normalizePractice,backupData,validateBackup,loadState,saveState,markRecord} from '../ui/state.js';
import {makeCloze} from '../lib/training.js';
import {validateChart,probabilitySummary} from '../lib/ai-contracts.js';
import {normalizeAPIUsage,requestAI,requestTimeoutMs} from '../lib/ai.js';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function loadFunction(name,context={}) {
  const line=source.split('\n').find(line=>new RegExp(`^(?:async )?function ${name}\\(`).test(line));
  assert.ok(line,`${name} exists`);
  const sandbox=vm.createContext({...context});
  if(name==='renderEvaluation'){sandbox.probabilitySummary=probabilitySummary;for(const fn of ['renderProbability','renderCoaching'])vm.runInContext(source.split('\n').find(l=>l.startsWith('function '+fn+'(')),sandbox);}
  vm.runInContext(line,sandbox);
  return sandbox;
}
function stateFor(owner='account-a') {
  return {schema:1,ownerAccountId:owner,selected:'task1-16',drafts:{private:{id:'private',text:'A private draft'}},attempts:[],words:[],generated:{},study:{},records:{},settings:{examDate:'2026-12-12'},migration:null};
}

test('account change archives the first account and never adopts its drafts into the second',()=>{
  const data=new Map(),original=stateFor();
  const sandbox=loadFunction('adoptOwner',{state:original,localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},selected:'task1-16',latestEvaluation:null,currentClozeKey:'',restorePractice(){},persist(){}});
  sandbox.adoptOwner('account-b');
  assert.equal(sandbox.state.ownerAccountId,'account-b');
  assert.deepEqual(Object.keys(sandbox.state.drafts),[]);
  assert.equal(JSON.parse(data.get('jamin-ielts-studio-v1:account:account-a')).drafts.private.text,'A private draft');
  sandbox.state.drafts.b={id:'b',text:'B private draft'};
  sandbox.adoptOwner('account-a');
  assert.equal(sandbox.state.drafts.private.text,'A private draft');
  assert.equal(sandbox.state.drafts.b,undefined);
  sandbox.adoptOwner('account-b');
  assert.equal(sandbox.state.drafts.b.text,'B private draft');
});

test('first anonymous training can associate with the first verified login',()=>{
  const state=stateFor();delete state.ownerAccountId;
  const sandbox=loadFunction('adoptOwner',{state,localStorage:{getItem(){return null},setItem(){}},persist(){}});
  sandbox.adoptOwner('first-login');
  assert.equal(sandbox.state.ownerAccountId,'first-login');
  assert.equal(sandbox.state.drafts.private.text,'A private draft');
});

test('cloud sync verifies owner, pulls before push, and does not overwrite or upload conflicts',async()=>{
  const operations=[];
  const state=stateFor();
  const conflicting={id:'ielts-v1-draft-c',payload:{kind:'draft',data:{id:'c',text:'local edit'}},updatedAt:'2026-11-28T00:00:00Z',dirty:true};
  const fresh={id:'ielts-v1-draft-fresh',payload:{kind:'draft',data:{id:'fresh',text:'new local'}},updatedAt:'2026-11-29T01:00:00Z',dirty:true};
  state.records={[conflicting.id]:conflicting,[fresh.id]:fresh};state.drafts.c={id:'c',text:'local edit'};
  const remote={...conflicting,payload:{kind:'draft',data:{id:'c',text:'remote edit'}},updatedAt:'2026-11-29T00:00:00Z'};
  const sandbox=loadFunction('syncNow',{
    syncing:false,syncLabel:'',state,updateIndicators(){},adoptOwner(){operations.push('adopt')},applyRecord,persist(){},toast(){},render(){},$:()=>null,
    document:{activeElement:{tagName:'TEXTAREA'}},
    sync:{getSession:()=>({user:{id:'account-a'}}),getUser:async()=>{operations.push('verify');return{id:'account-a'}},loadRecords:async()=>{operations.push('pull');return[remote]},saveRecord:async r=>{operations.push('push:'+r.id)}}
  });
  await sandbox.syncNow(true);
  assert.deepEqual(operations,['verify','adopt','pull','push:ielts-v1-draft-fresh']);
  assert.equal(state.drafts.c.text,'local edit');
  assert.equal(state.records[conflicting.id].conflict.payload.data.text,'remote edit');
  assert.equal(state.records[fresh.id].dirty,false);
});

test('insufficient chart evidence renders an unavailable total and TA instead of zero',()=>{
  const r={overallUnavailable:true,estimatedBand:null,bandRange:null,summary:'Cannot verify axis values',criteria:[{code:'TA',band:null,comment:'Source lacks numeric axis',evidence:[]},{code:'CC',band:6,comment:'Clear',evidence:[]},{code:'LR',band:6,comment:'Clear',evidence:[]},{code:'GRA',band:6,comment:'Clear',evidence:[]}],priorities:[],strengths:[],limitations:[]};
  const sandbox=loadFunction('renderEvaluation',{esc,renderUsage:()=>''});
  const html=sandbox.renderEvaluation(r);
  assert.ok(html.includes('题图信息不足，暂不估总分'));
  assert.ok(html.includes('待核验'));
  assert.ok(!html.includes('>null<'));
  assert.ok(!html.includes('>0<'));
});

test('feedback and student quotations remain escaped text',()=>{
  const sandbox=loadFunction('renderEvaluation',{esc,renderUsage:()=>''});
  const injected='<img src=x onerror=alert(1)>';
  const html=sandbox.renderEvaluation({bandRange:[5.5,6.5],summary:injected,criteria:[{code:'TR',band:6,comment:injected,evidence:[injected]}],priorities:[{original:injected,correction:injected,reason:injected}],strengths:[injected],revisedParagraph:injected,nextExercise:injected,limitations:[injected]});
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img'));
});

test('mismatched source answer is never rendered in model reading view',()=>{
  const sandbox=loadFunction('renderRead',{esc,promptPanel:()=>'',button:()=>'',icon:()=>''});
  const html=sandbox.renderRead({modelAvailable:false,task:2,paragraphs:['WRONG MODEL MUST NEVER APPEAR'],wordCount:280,paragraphRoles:['Introduction']});
  assert.ok(!html.includes('WRONG MODEL MUST NEVER APPEAR'));
  assert.ok(html.includes('这篇范文与题目不一致'));
});

test('timer uses a deadline after background sleep and retains paused remaining time',()=>{
  const sandbox=loadFunction('timerSeconds',{});
  const now=Date.now();
  assert.equal(sandbox.timerSeconds(null,{task:1}),1200);
  assert.equal(sandbox.timerSeconds(null,{task:2}),2400);
  assert.equal(sandbox.timerSeconds({running:false,remaining:75},{task:1}),75);
  assert.equal(sandbox.timerSeconds({running:true,deadline:now-5000},{task:1}),0);
  assert.ok(sandbox.timerSeconds({running:true,deadline:now+60000},{task:1})<=60);
});

test('usage metadata keeps only actual safe counters without inventing missing totals',()=>{
  assert.equal(normalizeAPIUsage(undefined),undefined);
  assert.equal(normalizeAPIUsage({prompt_tokens:'123',completion_tokens:-1,total_tokens:NaN}),undefined);
  assert.deepEqual(normalizeAPIUsage({prompt_tokens:123,completion_tokens:0,extra:'private',prompt_tokens_details:{cached_tokens:20,other:999},completion_tokens_details:{reasoning_tokens:0}}),{prompt_tokens:123,completion_tokens:0,prompt_tokens_details:{cached_tokens:20},completion_tokens_details:{reasoning_tokens:0}});
  assert.deepEqual(normalizeAPIUsage({total_tokens:Number.MAX_SAFE_INTEGER+1,prompt_tokens:50}),{prompt_tokens:50});
});

test('token display omits unavailable values and does not add cached or reasoning subsets',()=>{
  const sandbox=loadFunction('tokenUsageText');
  assert.equal(sandbox.tokenUsageText(undefined),'');
  assert.equal(sandbox.tokenUsageText({prompt_tokens:1200,completion_tokens:340,total_tokens:1540,prompt_tokens_details:{cached_tokens:500},completion_tokens_details:{reasoning_tokens:100}}),'输入 1,200 · 输出 340 · 合计 1,540 token');
  assert.equal(sandbox.tokenUsageText({prompt_tokens:600}),'输入 600 token');
  assert.equal(sandbox.tokenUsageText({prompt_tokens:0,completion_tokens:35,total_tokens:35}),'输入 0 · 输出 35 · 合计 35 token');
});

test('usage display stays absent for old records and escapes the model name',()=>{
  const {tokenUsageText}=loadFunction('tokenUsageText');
  const sandbox=loadFunction('renderUsage',{esc,tokenUsageText});
  assert.equal(sandbox.renderUsage({model:'old-model'}),'');
  const html=sandbox.renderUsage({usage:{total_tokens:400},model:'<script>private</script>'},'本次评价');
  assert.ok(html.includes('本次评价：合计 400 token'));
  assert.ok(!html.includes('<script>'));
});

test('AI client preserves measured response usage and model through validation; legacy responses still work',async()=>{
  const originalFetch=globalThis.fetch;
  const result={task:2,title:'Practice question',topic:'Education',questionType:'opinion',prompt:'Schools should teach practical skills. To what extent do you agree or disagree?'};
  const input={source:{task:2,title:'Education',topic:'Education',questionType:'opinion',prompt:'Do you agree that schools should teach practical skills?'}};
  const options={sync:{getHeaders:async()=>({Authorization:'Bearer mock-for-test'})}};
  const usage={prompt_tokens:876,completion_tokens:234,total_tokens:1110,prompt_tokens_details:{cached_tokens:512}};
  try {
    globalThis.fetch=async()=>new Response(JSON.stringify({result,model:'gpt-4.1-mini-2025-04-14',usage}),{status:200,headers:{'Content-Type':'application/json'}});
    const measured=await requestAI('generate',input,options);
    assert.deepEqual(measured.usage,usage);
    assert.equal(measured.model,'gpt-4.1-mini-2025-04-14');
    assert.equal(measured.task,2);
    globalThis.fetch=async()=>new Response(JSON.stringify({result}),{status:200,headers:{'Content-Type':'application/json'}});
    const legacy=await requestAI('generate',input,options);
    assert.ok(!Object.hasOwn(legacy,'usage'));
    assert.ok(!Object.hasOwn(legacy,'model'));
  } finally {globalThis.fetch=originalFetch;}
});

test('successful evaluation saves measured metadata with the original essay attempt',async()=>{
  const usage={prompt_tokens:1100,completion_tokens:850,total_tokens:1950};
  const result={estimatedBand:6,usage,model:'test-model'};
  const attempt={id:'a1',essayId:'task2-06',text:'My submitted essay',mode:'writing'};
  const saved=[];
  const sandbox=loadFunction('callEvaluate',{
    offlineNow:()=>false,localSaveOK:true,persist(){},busy:null,active:()=>({id:'task2-06',task:2}),currentTask:()=>({id:'task2-06',prompt:'Question'}),saveWriting:()=>attempt,
    sync:{getSession:()=>({user:{id:'u'}})},abortController:null,AbortController,aiMessage:'',render(){},
    evaluationInput:async()=>({task:2,prompt:'Question',essay:attempt.text}),scoreModel:()=> 'gpt-6.2-sol',requestAI:async(action,input,options)=>{assert.equal(options.modelChoice,'gpt-6.2-sol');return result},
    state:{attempts:[],settings:{}},changed:(kind,id,data)=>saved.push({kind,id,data}),markStudy(){},latestEvaluation:null,aiState:'unknown',view:'work',selected:'task2-06',workTab:'write',toast(){},loginModal(){}
  });
  await sandbox.callEvaluate();
  assert.equal(saved[0].data.text,attempt.text);
  assert.deepEqual(saved[0].data.evaluation.usage,usage);
  assert.deepEqual(saved[0].data.apiUsage,usage);
  assert.equal(saved[0].data.apiModel,'test-model');
});

async function bootApplication({loaded=null,online=true,session=true,hash=''}={}) {
  const events={window:{},document:{}},requests=[],saved=[],app={innerHTML:''};
  const state={schema:1,selected:'practice-original',practice:normalizePractice(),drafts:{},attempts:[],words:[],generated:{},study:{},records:{},settings:{examDate:'2026-12-12',targetBand:6.5},migration:{status:'fresh'}};
  const elements={app};
  const sandbox=vm.createContext({
    loadState:()=>state,migrateLegacy:()=>true,normalizePractice,saveState:s=>{saved.push(JSON.stringify(s));return true},markRecord,applyRecord,backupData,validateBackup,esc,
    document:{documentElement:{dataset:{}},visibilityState:'visible',activeElement:null,getElementById:id=>elements[id]||null,querySelectorAll:()=>[],addEventListener:(name,fn)=>events.document[name]=fn},
    window:{addEventListener:(name,fn)=>events.window[name]=fn,scrollTo(){}},location:{hash,href:'https://example.test/practice/'},history:{replaceState(){}},navigator:{onLine:online},
    createSyncClient:()=>({getSession:()=>session?{user:{id:'saved-account'},expiresAt:0}:null,getUser:async()=>requests.push('auth'),loadRecords:async()=>requests.push('sync')}),
    loadOfflineCorpus:async()=>loaded,getOfflineStatus:async()=>({ready:false,appReady:false,corpusReady:!!loaded,supported:true,essayCount:loaded?.corpus.essays.length||0,imageCount:0,assetCount:0}),
    fetch:async()=>{requests.push('fetch');throw Error('unexpected network')},requestAI:async()=>{requests.push('ai');throw Error('unexpected AI')},
    setInterval(){},setTimeout(){},clearTimeout(){},URL,Date,Intl,console
  });
  const executable=source.replace(/^import .*?;\n/gm,'');
  await vm.runInContext(`(async()=>{${executable}\n})()`,sandbox);
  return {sandbox,events,requests,saved,app,state};
}

test('empty public application opens an import screen with an expired saved login and makes no network requests',async()=>{
  const app=await bootApplication();
  assert.ok(app.app.innerHTML.includes('导入离线题库'));
  assert.ok(app.app.innerHTML.includes('打开网页无需账号'));
  assert.ok(!app.app.innerHTML.includes('题库暂时没有加载成功'));
  assert.deepEqual(app.requests,[]);
  app.events.window.online();
  app.events.window.offline();
  app.sandbox.document.visibilityState='hidden';
  app.events.document.visibilitychange();
  app.events.window.pagehide();
  assert.deepEqual(app.requests,[]);
  assert.ok(app.saved.length>0,'local state flushes without calling the account service');
});

test('current corpus counts support a single original Task 2 without fixed IDs or network',async()=>{
  const essay={id:'practice-original',task:2,number:1,title:'A small original test',titleZh:'原创测试',topic:'Learning',questionType:'opinion',questionTypeZh:'观点判断',prompt:'Which skill would you choose to learn?',paragraphs:['I would choose a skill that I can practise every day.'],paragraphRoles:['Opinion'],modelAvailable:true,modelComplete:true,imagePaths:[],notes:[]};
  const app=await bootApplication({loaded:{corpus:{essays:[essay],recommendedStartIds:[]}}});
  assert.ok(app.app.innerHTML.includes('当前题库 · 1 题'));
  assert.ok(app.app.innerHTML.includes('/ 1 篇'));
  assert.ok(!app.app.innerHTML.includes('58道'));
  assert.deepEqual(app.requests,[]);
});

test('ordinary draft updates only persist locally and do not invoke cloud services',()=>{
  const state={records:{}},writes=[];
  const sandbox=loadFunction('changed',{state,markRecord,persist:()=>writes.push('local'),sync:{getUser(){throw Error('network must not occur')}}});
  sandbox.changed('draft','original',{id:'original',text:'A new sentence.'});
  assert.deepEqual(writes,['local']);
  assert.equal(state.records['ielts-v1-draft-original'].payload.data.text,'A new sentence.');
  assert.equal(state.records['ielts-v1-draft-original'].dirty,true);
});

test('reopening restores the same paragraph, cloze positions, and saved answers',()=>{
  const originalStorage=globalThis.localStorage;
  const values=new Map();
  globalThis.localStorage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
  try {
    const originalText='We can learn a useful skill by practising slowly and comparing each attempt with the previous one.';
    const settings={essayId:'original-1',view:'work',tab:'recall',rate:75,scope:'1',hint:false,fullMode:false,seed:49};
    const cloze=makeCloze(originalText,{rate:settings.rate,seed:settings.seed});
    const positions=cloze.tokens.filter(t=>t.blank).map(t=>t.index);
    const key=`original-1-recall-1-75-blanks-49`;
    const state=stateFor();state.selected='original-1';state.practice=settings;state.drafts={[key]:{id:key,answers:{[positions[0]]:'retained'}}};
    assert.equal(saveState(state),true);
    const reloaded=loadState();
    const sandbox=loadFunction('restorePractice',{state:reloaded,selected:reloaded.selected,normalizePractice,workTab:'read',rate:25,scope:'all',hint:true,fullMode:true,seed:1,currentClozeKey:'old',recallResult:null});
    sandbox.restorePractice();
    assert.equal(sandbox.workTab,'recall');assert.equal(sandbox.scope,'1');assert.equal(sandbox.rate,75);assert.equal(sandbox.hint,false);assert.equal(sandbox.seed,49);assert.equal(sandbox.fullMode,false);
    const next=makeCloze(originalText,{rate:sandbox.rate,seed:sandbox.seed});
    assert.deepEqual(next.tokens.filter(t=>t.blank).map(t=>t.index),positions);
    assert.equal(reloaded.drafts[key].answers[positions[0]],'retained');
  } finally {if(originalStorage===undefined)delete globalThis.localStorage;else globalThis.localStorage=originalStorage;}
});

test('page hiding flushes text that has not received its last input event',()=>{
  const drafts={writing:{text:'Previous text.'}},state={drafts},persisted=[];
  const sandbox=loadFunction('flushDrafts',{view:'work',workTab:'write',active:()=>({id:'original-1'}),$:id=>id==='writing-text'?{value:'The final sentence typed before switching apps.'}:null,writingKey:()=> 'writing',draftFor:key=>drafts[key],currentTask:()=>({id:'original-1'}),setDraft:(id,patch)=>Object.assign(drafts[id],patch),persist:()=>{persisted.push(drafts.writing.text);return true},state});
  assert.equal(sandbox.flushDrafts(),true);
  assert.equal(persisted[0],'The final sentence typed before switching apps.');
});

test('a failed local save is reported as failed and retains the in-memory draft for export',()=>{
  const state={drafts:{d:{text:'Keep this unsaved text.'}}},messages=[];
  const sandbox=loadFunction('persist',{state,selected:'original',view:'work',workTab:'write',rate:50,scope:'0',hint:false,fullMode:false,seed:7,localSaveOK:true,lastStorageWarning:0,saveState:()=>false,updateSaveIndicators(){},toast:(...args)=>messages.push(args)});
  assert.equal(sandbox.persist(),false);
  assert.equal(sandbox.localSaveOK,false);
  assert.equal(state.drafts.d.text,'Keep this unsaved text.');
  assert.ok(messages[0][0].includes('保存失败'));
  assert.equal(messages[0][1],true);
});

test('offline AI evaluation saves the essay first and never calls login or the AI service',async()=>{
  const operations=[];
  const sandbox=loadFunction('callEvaluate',{busy:null,active:()=>({id:'original',task:2}),currentTask:()=>({id:'original'}),saveWriting:()=>{operations.push('save');return{id:'attempt',text:'My essay.'}},offlineNow:()=>true,localSaveOK:true,aiMessage:'',toast(){},render(){},loginModal:()=>operations.push('login'),requestAI:()=>operations.push('ai')});
  await sandbox.callEvaluate();
  assert.deepEqual(operations,['save']);
  assert.ok(sandbox.aiMessage.includes('AI 评价需要联网'));
});

test('only a verified local image mapping or an explicitly bundled source can render an image',()=>{
  const known=loadFunction('isKnownImage',{trustedImages:new Set(['assets/original.png'])}).isKnownImage;
  const local=loadFunction('safeCorpusImage',{isKnownImage:known,resolveCorpusImage:()=>null,bundledCorpus:false,corpusOrigin:'local',URL,location:{href:'https://example.test/app/'}});
  for(const path of ['https://tracker.example/secret.png','//tracker.example/p.png','data:image/png;base64,YQ==','assets/../other.png','assets/missing.png','assets/original.png'])assert.equal(local.safeCorpusImage(path),'');
  const mapped=loadFunction('safeCorpusImage',{isKnownImage:known,resolveCorpusImage:()=> 'data:image/png;base64,YQ==',bundledCorpus:false,corpusOrigin:'local'});
  assert.equal(mapped.safeCorpusImage('assets/original.png'),'data:image/png;base64,YQ==');
  const privateView=loadFunction('safeCorpusImage',{isKnownImage:known,resolveCorpusImage:()=>null,bundledCorpus:true,corpusOrigin:'bundled',URL,location:{href:'https://example.test/app/'}});
  assert.equal(privateView.safeCorpusImage('assets/original.png'),'https://example.test/app/assets/original.png');
  assert.equal(privateView.safeCorpusImage('https://tracker.example/p.png'),'');
});

test('untrusted backup image URLs and generated image charts never become page resources',()=>{
  const safeChart=loadFunction('renderSafeChart',{validateChart,renderChart(){throw Error('untrusted chart must not render')}}).renderSafeChart;
  const sandbox=loadFunction('promptPanel',{esc,renderSafeChart:safeChart,safeCorpusImage:()=>'',sourceLine:()=>'',renderUsage:()=>''});
  const html=sandbox.promptPanel({task:1},{prompt:'An original practice question',imagePaths:['https://tracker.example/p.png','javascript:alert(1)']});
  assert.ok(!html.includes('src='));assert.ok(!html.includes('href='));assert.ok(!html.includes('tracker.example'));
  const chart=sandbox.promptPanel({task:1},{prompt:'An original practice question',origin:'local',chart:{type:'image',dataUrl:'https://tracker.example/p.png'}});
  assert.ok(!chart.includes('tracker.example'));assert.ok(!chart.includes('<img'));
});

test('failed corpus import preserves the current corpus and never displays import success',async()=>{
  const old={essays:[{id:'original'}]},messages=[],applied=[];
  const sandbox=loadFunction('installOfflineCorpus',{corpus:old,offlineBusy:'',busy:null,flushDrafts(){},offlineMessage:'',offlineProgress:null,updateOfflinePanels(){},reportOfflineProgress(){},importOfflineCorpus:async()=>{throw Error('本机存储空间不足，原有题库保留。')},applyCorpus:c=>applied.push(c),refreshOfflineState:async()=>({ready:true}),route(){},toast:(message,error)=>messages.push({message,error})});
  await sandbox.installOfflineCorpus({name:'new-pack.json'});
  assert.equal(sandbox.corpus,old);assert.equal(applied.length,0);assert.equal(sandbox.offlineBusy,'');assert.ok(sandbox.offlineMessage.includes('原有题库保留'));
  assert.equal(messages.length,1);assert.equal(messages[0].error,true);assert.ok(!messages[0].message.includes('已保存在本机'));
});

test('training backup explicitly excludes credentials and the separate large corpus',()=>{
  const state=stateFor();state.practice=normalizePractice({tab:'recall',rate:50});
  state.access_token='must-not-export';state.session={refresh_token:'must-not-export'};state.corpus={largeImage:'must-not-export'};state.apiKey='must-not-export';
  const backup=backupData(state),serialized=JSON.stringify(backup);
  assert.ok(!serialized.includes('must-not-export'));
  assert.equal(backup.state.practice.rate,50);
  assert.equal(validateBackup(backup).drafts.private.text,'A private draft');
});

test('saved blank positions remain unchanged after scoring adds new priority words',()=>{
  const text='Small regular practice makes difficult tasks easier because each careful attempt reveals one useful detail to improve tomorrow.';
  const draft={},state={attempts:[]};
  const textFingerprint=loadFunction('textFingerprint').textFingerprint;
  const sandbox=loadFunction('buildSavedCloze',{draftFor:()=>draft,makeCloze,rate:25,seed:8,state,textFingerprint,setDraft:(_key,patch)=>Object.assign(draft,patch)});
  const before=sandbox.buildSavedCloze({id:'original'},text,'draft');
  const newPriority=before.tokens.find(t=>t.isWord&&!t.blank).text;
  state.attempts.push({essayId:'original',mode:'recall',wrong:[{expected:newPriority}]});
  const withoutSavedLayout=makeCloze(text,{rate:25,seed:8,priorityWords:[newPriority]});
  assert.notDeepEqual(withoutSavedLayout.hiddenIndexes,before.hiddenIndexes,'a meaningful change in priority would otherwise move a blank');
  const restored=sandbox.buildSavedCloze({id:'original'},text,'draft');
  assert.deepEqual([...restored.hiddenIndexes],[...before.hiddenIndexes]);
  assert.deepEqual(restored.tokens.filter(t=>t.blank).map(t=>t.index),before.tokens.filter(t=>t.blank).map(t=>t.index));
});

function filePickerDocument() {
  const inputs=[];
  const document={body:{appendChild(input){input.attached=true;inputs.push(input)}},createElement(tag){assert.equal(tag,'input');return {attached:false,files:[],events:{},addEventListener(name,fn){this.events[name]=fn},click(){assert.equal(this.attached,true,'file chooser must stay attached when opened')},remove(){this.attached=false}}}};
  return {document,inputs};
}

test('corpus file picker stays attached through selection and is removed after import or cancellation',async()=>{
  const {document,inputs}=filePickerDocument();let finishImport;const imports=[];
  const sandbox=loadFunction('chooseOfflineCorpus',{offlineBusy:'',busy:null,toast(){},document,installOfflineCorpus:file=>{imports.push(file);return new Promise(resolve=>finishImport=resolve)}});
  sandbox.chooseOfflineCorpus();
  const input=inputs[0],file={name:'original-pack.json'};input.files=[file];
  const pending=input.onchange();
  assert.equal(input.attached,true);
  assert.deepEqual(imports,[file]);
  finishImport();await pending;
  assert.equal(input.attached,false);
  sandbox.chooseOfflineCorpus();inputs[1].events.cancel();
  assert.equal(inputs[1].attached,false);
  assert.equal(imports.length,1);
});

test('backup and wordbook file picker stays attached through parsing and cleans up failed selections',async()=>{
  const {document,inputs}=filePickerDocument(),values=[],errors=[];
  const sandbox=loadFunction('pickJSON',{document,toast:message=>errors.push(message)});
  sandbox.pickJSON(value=>{assert.equal(inputs[0].attached,true);values.push(value)});
  inputs[0].files=[{size:10,text:async()=>'{"original":1}'}];
  await inputs[0].onchange();
  assert.equal(values[0].original,1);assert.equal(inputs[0].attached,false);
  sandbox.pickJSON(()=>{throw Error('must not parse invalid data')});
  inputs[1].files=[{size:10,text:async()=>'{invalid'}];
  await inputs[1].onchange();
  assert.equal(inputs[1].attached,false);assert.equal(errors.length,1);
  sandbox.pickJSON(()=>{});inputs[2].events.cancel();assert.equal(inputs[2].attached,false);
});

test('coaching cards escape feedback and identify optional improvements',()=>{const s=loadFunction('renderEvaluation',{esc,renderUsage:()=>''});const injected='<img src=x onerror=alert(1)>';const html=s.renderEvaluation({estimatedBand:7,criteria:[],priorities:[{type:'upgrade',original:injected,correction:'More precise',reason:'Optional'}],coaching:{targetBand:8,baselineBand:6.5,gaps:[{code:'CC',gap:injected,advice:'Group ideas'}],logic:{diagnosis:injected,steps:['Explain'],example:injected},stagePlan:'7 to 8'}});assert.match(html,/Band 8.0/);assert.match(html,/建议优化/);assert.ok(!html.includes('<img'));assert.match(html,/&lt;img/);});


test('browser timeout exceeds Astra backend limit and preserves fast models',()=>{assert.equal(requestTimeoutMs('evaluate','gpt-6.3-astra'),145000);assert.equal(requestTimeoutMs('evaluate','configured'),145000);assert.equal(requestTimeoutMs('evaluate','gpt-6.2-sol'),95000);assert.equal(requestTimeoutMs('health'),20000);});

test('probability UI displays all four metrics, uncalibrated label and historical fallback',()=>{
 const sandbox=loadFunction('renderEvaluation',{esc,renderUsage:()=>''});
 const probabilities=Array(19).fill(0);probabilities[12]=2;probabilities[13]=8;probabilities[14]=65;probabilities[15]=20;probabilities[16]=5;
 const html=sandbox.renderEvaluation({estimatedBand:7,bandRange:[6.5,7.5],bandProbabilities:probabilities,criteria:[]});
 for(const x of ['未校准','保底参考（≥90%）','最可能分数','冲刺参考（≥20%）','≥目标 8.0','65%','5%'])assert.ok(html.includes(x),x);
 assert.ok(sandbox.renderEvaluation({estimatedBand:7,criteria:[]}).includes('暂无概率分布'));
 assert.ok(!sandbox.renderEvaluation({overallUnavailable:true,bandProbabilities:probabilities,criteria:[]}).includes('考官概率估分'));
});
