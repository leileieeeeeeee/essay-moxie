import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {esc} from '../ui/charts.js';
import {applyRecord} from '../ui/state.js';

const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
function loadFunction(name,context={}) {
  const line=source.split('\n').find(line=>new RegExp(`^(?:async )?function ${name}\\(`).test(line));
  assert.ok(line,`${name} exists`);
  const sandbox=vm.createContext({...context});
  vm.runInContext(line,sandbox);
  return sandbox;
}
function stateFor(owner='account-a') {
  return {schema:1,ownerAccountId:owner,selected:'task1-16',drafts:{private:{id:'private',text:'A private draft'}},attempts:[],words:[],generated:{},study:{},records:{},settings:{examDate:'2026-12-12'},migration:null};
}

test('account change archives the first account and never adopts its drafts into the second',()=>{
  const data=new Map(),original=stateFor();
  const sandbox=loadFunction('adoptOwner',{state:original,localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},selected:'task1-16',latestEvaluation:null,currentClozeKey:'',persist(){}});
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
  const sandbox=loadFunction('renderEvaluation',{esc});
  const html=sandbox.renderEvaluation(r);
  assert.ok(html.includes('题图信息不足，暂不估总分'));
  assert.ok(html.includes('待核验'));
  assert.ok(!html.includes('>null<'));
  assert.ok(!html.includes('>0<'));
});

test('feedback and student quotations remain escaped text',()=>{
  const sandbox=loadFunction('renderEvaluation',{esc});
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
