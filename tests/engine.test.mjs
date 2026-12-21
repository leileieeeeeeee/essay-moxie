import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenize,wordCount,makeCloze,scoreCloze,alignDictation,generateOfflineTask} from '../lib/training.js';
import {validateChart,validateTask,validateEvaluation,validateAIInput,buildEvaluationPrompt} from '../lib/ai-contracts.js';
import {createSyncClient,mergeRecords,AUTH_KEY} from '../lib/sync.js';
import {createHandler,originIsAllowed,readBoundedJSON,selectSupabasePublicKey,sanitizeUsage} from '../supabase/functions/ielts-ai/handler.js';

test('tokenization is lossless and handles years, percentages, contractions and hyphens',()=>{
  const text="In 1990, don't re-use 25.5% of it.\n\nThat’s fine!";
  assert.equal(tokenize(text).map(t=>t.text).join(''),text);
  assert.equal(wordCount(text),9);
});
test('cloze uses stable indexes; increasing rates retains prior blanks',()=>{
  const text='One two three four five six seven eight nine ten eleven twelve.';
  const a=makeCloze(text,{rate:25,seed:'fixed'}),b=makeCloze(text,{rate:50,seed:'fixed'});
  assert.equal(a.blankCount,3);assert.equal(b.blankCount,6);
  assert.deepEqual(a,makeCloze(text,{rate:25,seed:'fixed'}));
  assert.ok(a.hiddenIndexes.every(i=>b.hiddenIndexes.includes(i)));
  assert.ok(a.tokens.filter(t=>t.blank).every(t=>t.isWord));
  const typed=Object.fromEntries(Object.entries(a.answers).map(([i,v])=>[i,v.toUpperCase()+'.']));
  assert.equal(scoreCloze(a,typed).score,100);
  assert.equal(scoreCloze(a,{}).wrong.length,3);
  assert.equal(makeCloze(text,{rate:0}).blankCount,0);
  assert.equal(makeCloze(text,{rate:100}).blankCount,12);
});
test('full alignment identifies insertions without offsetting every following word',()=>{
  const r=alignDictation('The city grew very quickly.','The big city grew very quickly.');
  assert.equal(r.distance,1);
  assert.deepEqual(r.errors.map(e=>[e.type,e.actual]),[['extra','big']]);
  assert.equal(r.operations.filter(e=>e.type==='correct').length,5);
  const m=alignDictation('The city grew very quickly.','The city grew quickly.');
  assert.deepEqual(m.errors.map(e=>[e.type,e.expected]),[['missing','very']]);
  assert.equal(alignDictation('The city grew.','the city grew!').score,100);
  assert.equal(alignDictation('','Extra words').score,0);
});
test('offline tasks supply complete consistent data for every Task1 format',()=>{
  for(const type of ['line','bar','pie','table','process','map'])for(let seed=0;seed<10;seed++){
    const task=generateOfflineTask({task:1,questionType:type},{seed});
    assert.equal(task.origin,'local');assert.equal(task.chart.type,type);
    assert.doesNotThrow(()=>validateChart(task.chart));
  }
  const essayTask=generateOfflineTask({task:2,topic:'Education'},{seed:4});
  assert.equal(essayTask.topic,'教育');assert.match(essayTask.prompt,/250 words/);
});
test('chart validator rejects mismatched and fabricated-looking chart contracts',()=>{
  assert.throws(()=>validateChart({type:'pie',title:'T',unit:'%',labels:['A','B'],series:[{name:'One',values:[30,40]}]}),/100/);
  assert.throws(()=>validateChart({type:'line',title:'T',unit:'people',labels:['A','B'],series:[{name:'One',values:[30]}]}),/匹配/);
  assert.throws(()=>validateChart({type:'map',title:'T',maps:[]}),/两张|2/);
  assert.throws(()=>validateTask({task:2,title:'Other',prompt:'Prompt',topic:'T',questionType:'Q'},1),/Task/);
  assert.throws(()=>validateAIInput('evaluate',{task:1,prompt:'Graph',essay:'The graph increases.'}),/图表/);
  assert.throws(()=>validateAIInput('evaluate',{task:1,prompt:'Graph',essay:'The graph increases.',chart:{type:'image',dataUrl:'https://evil.invalid/image.png'}}),/图片/);
});
test('AI feedback removes unsupported evidence and clearly labels uncertainty',()=>{
  const value={estimatedBand:6,bandRange:[5.5,6.5],criteria:['TR','CC','LR','GRA'].map(code=>({code,band:6,comment:'Comment',evidence:code==='TR'?['I believe parks matter.','Invented quotation.']:[]})),summary:'Summary',strengths:['Strength'],priorities:[{original:'Invented sentence.',correction:'A correction.',reason:'Reason'},{original:'parks matter',correction:'parks are important',reason:'Reason'}],revisedParagraph:'A revised paragraph.',nextExercise:'Task',limitations:[]};
  const result=validateEvaluation(value,{task:2,essay:'I believe parks matter.'});
  assert.deepEqual(result.criteria[0].evidence,['I believe parks matter.']);
  assert.equal(result.priorities.length,1);
  assert.ok(result.limitations.some(s=>s.includes('引文')));
  assert.ok(result.limitations.some(s=>s.includes('短')));
  assert.ok(result.limitations.some(s=>s.includes('不是雅思官方')));
  assert.match(buildEvaluationPrompt({task:1,prompt:'X',essay:'Y',chart:{type:'image',dataUrl:'data:image/png;base64,AAAA'}}),/原始题图/);
});
test('incomplete source diagrams explicitly withhold TA and total; omitted fields still reject',()=>{
  const value={evidenceSufficient:false,estimatedBand:null,bandRange:null,criteria:['TA','CC','LR','GRA'].map(code=>({code,band:code==='TA'?null:6,comment:'The source image is incomplete.',evidence:[]})),summary:'Only language feedback is available.',strengths:[],priorities:[],revisedParagraph:'',nextExercise:'Attach the complete diagram.',limitations:['The vertical axis is cropped.']};
  const options={task:1,essay:'The total increased.'};
  const result=validateEvaluation(value,options);
  assert.equal(result.estimatedBand,null);assert.equal(result.bandRange,null);assert.equal(result.criteria[0].band,null);assert.equal(result.overallUnavailable,true);
  assert.deepEqual(validateEvaluation(result,options).limitations,result.limitations);
  assert.throws(()=>validateEvaluation({...value,estimatedBand:undefined},options),/空总分/);
  assert.throws(()=>validateEvaluation({...value,criteria:value.criteria.map(c=>c.code==='TA'?{...c,band:undefined}:c)},options),/null/);
  assert.throws(()=>validateEvaluation({...value,criteria:value.criteria.map(c=>c.code==='TA'?{...c,code:'TR'}:c)},{task:2,essay:options.essay}),/分数/);
});

function fakeStorage(initial={}){const map=new Map(Object.entries(initial));return{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
const auth={access_token:'verified-session-token',refresh_token:'refresh',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'user-1',email:'test@example.invalid'}};
const response=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
test('sync filters by authenticated owner and IELTS prefix; POST cannot touch old ids',async()=>{
  const calls=[];
  const client=createSyncClient({storage:fakeStorage({[AUTH_KEY]:JSON.stringify(auth)}),fetchImpl:async(url,opts)=>{calls.push({url,opts});if(url.endsWith('/auth/v1/user'))return response(auth.user);if(opts.method==='GET')return response([{client_id:'ielts-v1-draft-1',payload:{kind:'draft'},updated_at:'2026-01-01T00:00:00Z',deleted_at:null}]);return new Response(null,{status:204});}});
  const rows=await client.loadRecords();assert.equal(rows.length,1);
  const read=calls.find(c=>c.url.includes('/rest/v1/essay_records'));
  const query=new URL(read.url).searchParams;assert.equal(query.get('user_id'),'eq.user-1');assert.equal(query.get('client_id'),'like.ielts-v1-*');
  await assert.rejects(()=>client.saveRecord({id:'old-pte',payload:{}}),/编号/);
  await client.saveRecord({id:'ielts-v1-draft-2',payload:{kind:'draft',data:{essay:'Writing'}},updatedAt:'2026-01-01T00:00:00Z'});
  const posted=JSON.parse(calls.at(-1).opts.body)[0];assert.equal(posted.user_id,'user-1');assert.equal(posted.client_id,'ielts-v1-draft-2');
});
test('sync refresh is serialized and first merge retains a dirty local conflict',async()=>{
  let refreshes=0;
  const client=createSyncClient({storage:fakeStorage({[AUTH_KEY]:JSON.stringify({...auth,expires_at:1})}),fetchImpl:async(url)=>{assert.match(url,/refresh_token/);refreshes++;return response(auth);}});
  await Promise.all([client.getHeaders(),client.getHeaders(),client.getHeaders()]);assert.equal(refreshes,1);
  const merged=mergeRecords([{id:'ielts-v1-draft-x',payload:{essay:'local'},updatedAt:'2026-01-01T00:00:00Z',dirty:true}],[{id:'ielts-v1-draft-x',payload:{essay:'remote'},updatedAt:'2026-01-02T00:00:00Z'}]);
  assert.equal(merged[0].payload.essay,'local');assert.equal(merged[0].conflict.remote.payload.essay,'remote');
});

const legacyAnon='eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.test-signature';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:legacyAnon,OPENAI_API_KEY:'secret-only-in-server',OPENAI_MODEL:'gpt-4.1-mini'};
test('Edge selects modern default publishable key and never substitutes privileged keys',()=>{
  const defaultKey='sb_publishable_default_12345678901234567890';
  const namedKey='sb_publishable_named_12345678901234567890';
  assert.equal(selectSupabasePublicKey({SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({named:namedKey,default:defaultKey}),SUPABASE_ANON_KEY:legacyAnon}),defaultKey);
  assert.equal(selectSupabasePublicKey({SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:'sb_secret_12345678901234567890',named:namedKey})}),namedKey);
  assert.equal(selectSupabasePublicKey({SUPABASE_PUBLISHABLE_KEYS:'invalid JSON',SUPABASE_ANON_KEY:legacyAnon}),legacyAnon);
  assert.equal(selectSupabasePublicKey({SUPABASE_PUBLISHABLE_KEY:'sb_secret_12345678901234567890',SUPABASE_ANON_KEY:'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signature'}),'');
});
const origin='https://leileieeeeeeee.github.io';
const post=(body,extra={})=>new Request('https://example.supabase.co/functions/v1/ielts-ai',{method:'POST',headers:{Origin:origin,Authorization:'Bearer session-token','Content-Type':'application/json',...extra},body:JSON.stringify(body)});
test('Edge rejects wrong origins and missing/invalid auth before model calls',async()=>{
  let calls=0;const handler=createHandler(env,{fetchImpl:async()=>{calls++;return response({error:'bad'},401);}});
  let r=await handler(post({}, {Origin:'https://untrusted.invalid'}));assert.equal(r.status,403);assert.equal(calls,0);
  r=await handler(new Request('https://example.supabase.co/f',{headers:{Origin:origin}}));assert.equal(r.status,401);assert.equal(calls,0);
  r=await handler(post({action:'generate',input:{source:{task:2,prompt:'Topic'}}}));assert.equal(r.status,401);assert.equal(calls,1);
  assert.equal(originIsAllowed('https://leileieeeeeeee.github.io.evil.invalid'),false);
  assert.equal(originIsAllowed('http://localhost:3000','',false),false);
  assert.equal(originIsAllowed('http://localhost:3000','',true),true);
});
test('Edge health verifies auth without model request; missing key is explicit',async()=>{
  let calls=0;const handler=createHandler({...env,OPENAI_API_KEY:''},{fetchImpl:async()=>{calls++;return response({id:'user-1'});}});
  const r=await handler(new Request('https://example.supabase.co/f',{headers:{Origin:origin,Authorization:'Bearer token'}}));
  assert.equal(r.status,200);assert.equal((await r.json()).configured,false);assert.equal(calls,1);
});
test('Edge request quota is checked persistently before paid API and generated result validates',async()=>{
  const calls=[];
  const handler=createHandler(env,{fetchImpl:async(url,opts)=>{
    calls.push({url,opts});
    if(url.endsWith('/auth/v1/user'))return response({id:'user-1'});
    if(url.includes('ielts_ai_reserve_quota'))return response({allowed:true,remaining:29});
    const body=JSON.parse(opts.body);assert.equal(body.store,false);assert.equal(body.response_format.type,'json_object');
    return response({choices:[{finish_reason:'stop',message:{content:JSON.stringify({task:2,title:'A different topic',topic:'education',questionType:'Opinion',prompt:'Some think schools should teach practical skills. To what extent do you agree or disagree? Write at least 250 words.'})}}]});
  }});
  const r=await handler(post({action:'generate',input:{source:{task:2,prompt:'Education original'}}}));assert.equal(r.status,200);
  const data=await r.json();assert.equal(data.result.origin,'ai');assert.equal(calls.length,3);
  assert.ok(calls[1].url.includes('reserve_quota'));assert.equal(calls[2].url,'https://api.openai.com/v1/chat/completions');
  const rateLimited=createHandler(env,{fetchImpl:async url=>url.endsWith('/user')?response({id:'user-1'}):response({allowed:false,reason:'daily'})});
  const denied=await rateLimited(post({action:'generate',input:{source:{task:2,prompt:'Education'}}}));assert.equal(denied.status,429);
});
test('Edge returns only valid reported usage and succeeds when usage is absent or malformed',async()=>{
  const valid={prompt_tokens:1643,completion_tokens:887,total_tokens:2530,prompt_tokens_details:{cached_tokens:1024,private_detail:'do-not-return'},completion_tokens_details:{reasoning_tokens:0,private_detail:'do-not-return'},private_detail:'do-not-return'};
  const expected={prompt_tokens:1643,completion_tokens:887,total_tokens:2530,prompt_tokens_details:{cached_tokens:1024},completion_tokens_details:{reasoning_tokens:0}};
  assert.deepEqual(sanitizeUsage(valid),expected);
  assert.equal(sanitizeUsage(undefined),undefined);
  assert.equal(sanitizeUsage({}),undefined);
  assert.equal(sanitizeUsage({prompt_tokens:'123',completion_tokens:-1,total_tokens:Infinity,prompt_tokens_details:{cached_tokens:0.5},completion_tokens_details:{reasoning_tokens:Number.MAX_SAFE_INTEGER+1}}),undefined);
  assert.deepEqual(sanitizeUsage({prompt_tokens:0,completion_tokens:null,total_tokens:'0',prompt_tokens_details:[],completion_tokens_details:{reasoning_tokens:12}}),{prompt_tokens:0,completion_tokens_details:{reasoning_tokens:12}});
  for(const usage of [undefined,valid,{prompt_tokens:'123',completion_tokens:-1,total_tokens:1.5},'invalid']){
    const handler=createHandler(env,{fetchImpl:async url=>{
      if(url.endsWith('/auth/v1/user'))return response({id:'user-1'});
      if(url.endsWith('/rpc/ielts_ai_reserve_quota'))return response({allowed:true});
      return response({usage,provider_private:'do-not-return',choices:[{finish_reason:'stop',message:{content:JSON.stringify({task:2,title:'Practice',topic:'Education',questionType:'Opinion',prompt:'Should schools teach practical skills? Write at least 250 words.'})}}]});
    }});
    const result=await handler(post({action:'generate',input:{source:{task:2,prompt:'Education'}}}));
    assert.equal(result.status,200);const body=await result.json();assert.equal(body.result.origin,'ai');
    if(usage===valid)assert.deepEqual(body.usage,expected);else assert.equal(Object.hasOwn(body,'usage'),false);
    assert.ok(!JSON.stringify(body).includes('do-not-return'));
  }
});
test('Edge denies authenticated accounts outside the AI allowlist before calling the model',async()=>{
  const calls=[];
  const handler=createHandler(env,{fetchImpl:async url=>{
    calls.push(url);
    if(url.endsWith('/auth/v1/user'))return response({id:'unapproved-user'});
    if(url.endsWith('/rpc/ielts_ai_reserve_quota'))return response({allowed:false,reason:'account'});
    throw new Error('An unapproved account must never reach a paid model endpoint.');
  }});
  const result=await handler(post({action:'generate',input:{source:{task:2,prompt:'Education'}}}));
  assert.equal(result.status,403);assert.equal((await result.json()).error.code,'ai_access_denied');
  assert.equal(calls.length,2);assert.ok(!calls.includes('https://api.openai.com/v1/chat/completions'));
});
test('Edge distinguishes known provider 429 causes without exposing provider content',async()=>{
  const cases=[
    {code:'credit_balance_exhausted',type:'insufficient_quota',expectedCode:'provider_quota',message:/可用余额/},
    {code:'organization_spend_limit_exceeded',type:'insufficient_quota',expectedCode:'provider_quota',message:/组织.*支出/},
    {code:'project_spend_limit_exceeded',type:'insufficient_quota',expectedCode:'provider_quota',message:/项目.*支出/},
    {code:'organization_usage_limit_exceeded',type:'insufficient_quota',expectedCode:'provider_quota',message:/组织.*用量/},
    {code:'insufficient_quota',expectedCode:'provider_quota',message:/余额不足或账户额度/},
    {code:'billing_hard_limit_reached',expectedCode:'provider_quota',message:/计费用量上限/},
    {code:'rate_limit_exceeded',type:'insufficient_quota',expectedCode:'provider_rate_limit',message:/稍后重试/},
    {code:'slow_down',expectedCode:'provider_rate_limit',message:/稍后重试/},
    {code:'unrecognized-code',type:'insufficient_quota',expectedCode:'provider_quota',message:/余额不足或账户额度/},
    {code:'unrecognized-code',type:'unrecognized-type',expectedCode:'provider_429_unknown',message:/暂未确定/},
  ];
  for(const item of cases){
    const handler=createHandler(env,{fetchImpl:async url=>{
      if(url.endsWith('/auth/v1/user'))return response({id:'user-1'});
      if(url.endsWith('/rpc/ielts_ai_reserve_quota'))return response({allowed:true});
      return response({error:{code:item.code,type:item.type,message:'never-return-provider-raw-message',secret:'never-return-secret'}},429);
    }});
    const result=await handler(post({action:'generate',input:{source:{task:2,prompt:'Education'}}}));
    assert.equal(result.status,429);const text=await result.text(),body=JSON.parse(text);
    assert.equal(body.error.code,item.expectedCode);assert.match(body.error.message,item.message);
    assert.ok(!text.includes('never-return'));assert.ok(!text.includes('unrecognized-code'));
  }
  const malformed=createHandler(env,{fetchImpl:async url=>url.endsWith('/auth/v1/user')?response({id:'user-1'}):url.endsWith('/rpc/ielts_ai_reserve_quota')?response({allowed:true}):new Response('non-json-private-upstream-error',{status:429})});
  const result=await malformed(post({action:'generate',input:{source:{task:2,prompt:'Education'}}}));
  assert.equal(result.status,429);const body=await result.json();assert.equal(body.error.code,'provider_429_unknown');assert.ok(!JSON.stringify(body).includes('private-upstream'));
});
test('Edge body limit and Task1 missing image fail before quota or inference',async()=>{
  await assert.rejects(()=>readBoundedJSON(new Request('https://x.invalid',{method:'POST',body:'{"x":"long"}'}),5),/过大/);
  let calls=0;const handler=createHandler(env,{fetchImpl:async()=>{calls++;return response({id:'user-1'});}});
  const r=await handler(post({action:'evaluate',input:{task:1,prompt:'Graph',essay:'The graph shows a change.'}}));assert.equal(r.status,400);assert.equal(calls,1);
});


test('model selection is allowlisted, authenticated and quota checked; no silent fallback',async()=>{
  let sent=[],quota=0;
  const handler=createHandler(env,{fetchImpl:async(url,opts)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:'user-1'});
    if(url.includes('ielts_ai_reserve_quota')){quota++;return response({allowed:true});}
    sent.push(JSON.parse(opts.body));return response({error:{code:'model_not_found'}},404);
  }});
  const body={action:'evaluate',input:{task:2,prompt:'A question',essay:'A response'}};
  let r=await handler(post({...body,modelChoice:'arbitrary-expensive-model'}));assert.equal(r.status,400);assert.equal(quota,0);assert.equal(sent.length,0);
  r=await handler(post({...body,modelChoice:'gpt-6.2-sol'}));assert.equal(r.status,503);assert.equal((await r.json()).error.code,'model_unavailable');assert.equal(quota,1);assert.equal(sent.length,1);assert.equal(sent[0].model,'gpt-6.2-sol');assert.equal(sent[0].reasoning_effort,'low');
  r=await handler(post({...body,modelChoice:'gpt-6.3-astra'}));assert.equal(r.status,503);assert.equal(sent[1].model,'gpt-6.3-astra');
  r=await handler(post({...body,modelChoice:'gpt-4.1'}));assert.equal(r.status,503);assert.equal(sent[2].model,'gpt-4.1');assert.equal(sent[2].reasoning_effort,undefined);
});

test('Astra gets a 120s provider budget without fast-mode charges or automatic retries',async()=>{
  const durations=[],sent=[];
  const handler=createHandler(env,{timeoutSignal:ms=>{durations.push(ms);return AbortSignal.abort(new DOMException('timeout','TimeoutError'));},fetchImpl:async(url,opts)=>{
    if(url.endsWith('/auth/v1/user'))return response({id:'user-1'});
    if(url.includes('ielts_ai_reserve_quota'))return response({allowed:true});
    sent.push(JSON.parse(opts.body));throw new DOMException('timeout','TimeoutError');
  }});
  const body={action:'evaluate',input:{task:2,prompt:'A question',essay:'A response'}};
  let r=await handler(post({...body,modelChoice:'gpt-6.3-astra'}));
  assert.equal(r.status,504);assert.match((await r.json()).error.message,/120 秒/);assert.equal(sent.length,1);assert.equal(sent[0].reasoning_effort,'low');assert.equal(sent[0].service_tier,undefined);
  r=await handler(post({...body,modelChoice:'gpt-6.2-sol'}));assert.equal(r.status,504);assert.match((await r.json()).error.message,/70 秒/);assert.deepEqual(durations,[120000,70000]);assert.equal(sent.length,2);
});

test('Astra probe keeps auth and quota, sends only fixed short JSON and verifies actual model',async()=>{
  const calls=[];
  const handler=createHandler(env,{timeoutSignal:ms=>{assert.equal(ms,35000);return new AbortController().signal},fetchImpl:async(url,opts)=>{
    calls.push(url);
    if(url.endsWith('/auth/v1/user'))return response({id:'user-1'});
    if(url.includes('ielts_ai_reserve_quota'))return response({allowed:true});
    const body=JSON.parse(opts.body);assert.equal(body.model,'gpt-6.3-astra');assert.equal(body.max_completion_tokens,512);assert.equal(body.store,false);assert.ok(!JSON.stringify(body).includes('private essay'));
    return response({model:'gpt-6.3-astra',choices:[{finish_reason:'stop',message:{content:'{"ok":true}'}}],usage:{total_tokens:100}});
  }});
  const r=await handler(post({action:'probe',input:{essay:'private essay'}}));assert.equal(r.status,200);assert.equal((await r.json()).result.ok,true);assert.equal(calls.length,3);
});
