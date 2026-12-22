import {SUPABASE_URL} from './sync.js';
import {validateAIInput,validateTask,validateEvaluation} from './ai-contracts.js?v=4410';
export {buildGenerationPrompt,buildEvaluationPrompt,validateTask,validateEvaluation,validateChart} from './ai-contracts.js?v=4410';
export const DEFAULT_AI_ENDPOINT = `${SUPABASE_URL}/functions/v1/ielts-ai`;
// Preserve only measured provider counters. Missing counters remain missing.
export function normalizeAPIUsage(value) {
  if(!value||typeof value!=='object'||Array.isArray(value))return undefined;
  const result={};
  const valid=n=>Number.isSafeInteger(n)&&n>=0;
  for(const key of ['prompt_tokens','completion_tokens','total_tokens'])if(valid(value[key]))result[key]=value[key];
  for(const [group,key] of [['prompt_tokens_details','cached_tokens'],['completion_tokens_details','reasoning_tokens']]) {
    if(value[group]&&typeof value[group]==='object'&&!Array.isArray(value[group])&&valid(value[group][key]))result[group]={[key]:value[group][key]};
  }
  return Object.keys(result).length?result:undefined;
}
export function requestTimeoutMs(action,modelChoice='configured'){return action==='health'?20_000:action==='probe'?60_000:action==='evaluate'&&(modelChoice==='gpt-6.3-astra'||modelChoice==='configured')?145_000:95_000;}
export async function requestAI(action,input={}, {sync,endpoint=DEFAULT_AI_ENDPOINT,signal,modelChoice='configured',authRetry=true}={}) {
  if(!sync)throw new Error('请先登录原来的同步账号，然后连接 AI 服务。');
  const url=new URL(endpoint);
  const trusted=new URL(SUPABASE_URL);
  if(url.origin!==trusted.origin||url.pathname!=='/functions/v1/ielts-ai'||url.search||url.hash)throw new Error('AI 地址必须是此账号项目的 /functions/v1/ielts-ai，避免把登录令牌发送到其他网站。');
  const headers=await sync.getHeaders();
  const clean=action==='health'?null:action==='probe'?{}:validateAIInput(action,input);
  const timeout=AbortSignal.timeout(requestTimeoutMs(action,modelChoice));
  const combined=signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,timeout]):signal?(()=>{const controller=new AbortController();for(const source of [signal,timeout]){if(source.aborted)controller.abort(source.reason);else source.addEventListener('abort',()=>controller.abort(source.reason),{once:true});}return controller.signal;})():timeout;
  let response,body;
  const startedAt=Date.now();
  try {
    response=await fetch(url.href,{method:action==='health'?'GET':'POST',headers:{...headers,'Content-Type':'application/json'},...(clean?{body:JSON.stringify({action,input:clean,...(action==='evaluate'&&modelChoice!=='configured'?{modelChoice}:{})})}:{}),signal:combined,cache:'no-store',credentials:'omit'});
    body=await response.json().catch(error=>{if(combined.aborted||error?.name==='AbortError'||error?.name==='TimeoutError')throw error;return null;});
  } catch(error) {
    if(error.name==='AbortError'||error.name==='TimeoutError')throw new Error('AI 请求已取消或超时。作文已保留，可以稍后重试。');
    throw new Error('暂时无法连接 AI 服务。可能尚未部署或网络不可达；你仍可复制评价提示词在 ChatGPT 中使用。');
  }
  const elapsedMs=Math.max(0,Date.now()-startedAt);
  if(!response.ok||body?.error) {
    if(response.status===404)throw new Error('AI 服务尚未部署。范文和默写可正常使用；请先完成 AI 连接，或复制提示词到 ChatGPT。');
    // The Edge Function emits session_invalid BEFORE reserving quota or calling a model.
    // Refresh once only for this explicit rejection, never replay timeouts or uncertain POSTs.
    if(response.status===401&&body?.error?.code==='session_invalid'&&authRetry&&!signal?.aborted){
      await sync.getHeaders({force:true,rejectedToken:headers.Authorization?.replace(/^Bearer /,'')});
      if(signal?.aborted)throw new Error('AI 请求已取消。作文已保留。');
      return requestAI(action,input,{sync,endpoint,signal,modelChoice,authRetry:false});
    }
    if(response.status===401)throw new Error('账号授权未通过，请重新检查 AI 连接；若凭证已失效再登录。作文已保留。');
    if(response.status===429)throw new Error(body?.error?.message||'AI 请求过于频繁或今日额度已用完，请稍后再试。');
    throw new Error(body?.error?.message||body?.message||`AI 服务暂不可用（${response.status}）。作文已保留。`);
  }
  if(action==='health')return body;
  if(!body)throw new Error('AI 服务没有返回有效 JSON。作文已保留，请稍后重试。');
  const result=body.result||body;
  const validated=action==='probe'?(result.ok===true?{ok:true}:(()=>{throw Error('测速未返回有效结果。')})()):action==='generate'?validateTask(result,clean.source.task):validateEvaluation(result,clean);
  const usage=normalizeAPIUsage(body.usage);
  const model=typeof body.model==='string'&&body.model.trim()&&body.model.length<=200?body.model.trim():undefined;
  if(action==='evaluate'&&modelChoice!=='configured'&&(!model||!(model===modelChoice||model.startsWith(modelChoice+'-20'))))throw new Error('模型不匹配：请求 '+modelChoice+'，服务返回 '+(model||'未知')+'。未保存评分，请检查模型权限与版本。');
  const providerElapsedMs=Number.isSafeInteger(body.providerElapsedMs)&&body.providerElapsedMs>=0?body.providerElapsedMs:undefined;
  return {...validated,elapsedMs,...(providerElapsedMs!==undefined?{providerElapsedMs}:{}),...(usage?{usage}:{}),...(model?{model}:{})};
}


// Two separate authorized API requests, each with its own quota reservation and timeout.
export async function requestSplitEvaluation(input,options={},onAssessed=()=>{}) {
  const locked=await requestAI('evaluate',{...input,scoringProfile:'examiner-v1'},options);
  onAssessed(locked);
  const coached=await requestAI('evaluate',{...input,scoringProfile:'coach-v1',lockedEvaluation:locked},options);
  // Protect frozen scores at the client too; UI stores the first assessment even if coaching fails.
  const usage={};
  for(const k of ['prompt_tokens','completion_tokens','total_tokens'])if(Number.isSafeInteger(locked.usage?.[k])&&Number.isSafeInteger(coached.usage?.[k]))usage[k]=locked.usage[k]+coached.usage[k];
  return {...coached,criteria:locked.criteria,estimatedBand:locked.estimatedBand,bandRange:locked.bandRange,bandProbabilities:locked.bandProbabilities,evidenceSufficient:locked.evidenceSufficient,scoringProfile:'split-v1',usage:Object.keys(usage).length?usage:undefined,elapsedMs:locked.elapsedMs+coached.elapsedMs};
}


