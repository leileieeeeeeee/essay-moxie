import {SUPABASE_URL} from './sync.js';
import {validateAIInput,validateTask,validateEvaluation} from './ai-contracts.js';
export {buildGenerationPrompt,buildEvaluationPrompt,validateTask,validateEvaluation,validateChart} from './ai-contracts.js';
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
export async function requestAI(action,input={}, {sync,endpoint=DEFAULT_AI_ENDPOINT,signal,modelChoice='configured'}={}) {
  if(!sync)throw new Error('请先登录原来的同步账号，然后连接 AI 服务。');
  const url=new URL(endpoint);
  const trusted=new URL(SUPABASE_URL);
  if(url.origin!==trusted.origin||url.pathname!=='/functions/v1/ielts-ai'||url.search||url.hash)throw new Error('AI 地址必须是此账号项目的 /functions/v1/ielts-ai，避免把登录令牌发送到其他网站。');
  const headers=await sync.getHeaders();
  const clean=action==='health'?null:validateAIInput(action,input);
  const timeout=AbortSignal.timeout(85_000);
  const combined=signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,timeout]):signal||timeout;
  let response;
  try {
    response=await fetch(url.href,{method:action==='health'?'GET':'POST',headers:{...headers,'Content-Type':'application/json'},...(clean?{body:JSON.stringify({action,input:clean,...(action==='evaluate'&&modelChoice!=='configured'?{modelChoice}:{})})}:{}),signal:combined,cache:'no-store',credentials:'omit'});
  } catch(error) {
    if(error.name==='AbortError'||error.name==='TimeoutError')throw new Error('AI 请求已取消或超时。作文已保留，可以稍后重试。');
    throw new Error('暂时无法连接 AI 服务。可能尚未部署或网络不可达；你仍可复制评价提示词在 ChatGPT 中使用。');
  }
  const body=await response.json().catch(()=>null);
  if(!response.ok||body?.error) {
    if(response.status===404)throw new Error('AI 服务尚未部署。范文和默写可正常使用；请先完成 AI 连接，或复制提示词到 ChatGPT。');
    if(response.status===401)throw new Error('账号登录已过期，请重新登录后调用 AI。');
    if(response.status===429)throw new Error(body?.error?.message||'AI 请求过于频繁或今日额度已用完，请稍后再试。');
    throw new Error(body?.error?.message||body?.message||`AI 服务暂不可用（${response.status}）。作文已保留。`);
  }
  if(action==='health')return body;
  const result=body.result||body;
  const validated=action==='generate'?validateTask(result,clean.source.task):validateEvaluation(result,clean);
  const usage=normalizeAPIUsage(body.usage);
  const model=typeof body.model==='string'&&body.model.trim()&&body.model.length<=200?body.model.trim():undefined;
  if(action==='evaluate'&&modelChoice!=='configured'&&(!model||!(model===modelChoice||model.startsWith(modelChoice+'-20'))))throw new Error('模型不匹配：请求 '+modelChoice+'，服务返回 '+(model||'未知')+'。未保存评分，请检查模型权限与版本。');
  return {...validated,...(usage?{usage}:{}),...(model?{model}:{})};
}

