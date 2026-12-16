'use strict';
const $=s=>document.querySelector(s),main=$('#main'),dlg=$('#dialog'),file=$('#file'),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=n=>Number(n).toLocaleString('en-US'),pct=(a,b)=>b?Math.round(100*a/b)+'%':'—',nl=n=>String(n).padStart(2,'0'),day=(d=new Date())=>d.getFullYear()+'-'+nl(d.getMonth()+1)+'-'+nl(d.getDate()),delDay=(d,v)=>{const dt=new Date(d+'T12:00:00');dt.setDate(dt.getDate()-v);return day(dt)},rnd=a=>a[Math.floor(Math.random()*a.length)],shuffle=a=>{for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a},safeRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),rx=w=>new RegExp('(?<![a-zA-Z])('+safeRe(w)+')(?![a-zA-Z])','ig');
const pic={
book:'M12 6C8 3 5 3 2 4v15c3-1 6-1 10 1 4-2 7-2 10-1V4c-3-1-6-1-10 2v14',
quiz:'M4 5h10M4 11h6M4 17h4m11-12 3 3-10 10-4 1 1-4Z',
stats:'M4 20V10m8 10V4m8 16v-7',test:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 6-6m-1 1V4l4-3v4h3l-4 3z',
cloud:'M6 18H5a4 4 0 0 1-1-7.9A7.5 7.5 0 0 1 18.6 9 4.6 4.6 0 0 1 19 18h-1M8 15l3 3 5-6',
setting:'m10 2-.7 2.7-2.3 1.2-2.6-.7-2.2 4 2.1 2v2l-2.1 2 2.2 4 2.7-.8 2.1 1.1.8 2.5h4l.8-2.5 2.1-1.1 2.7.8 2.2-4-2.1-2v-2l2.1-2-2.2-4-2.6.7-2.3-1.2L14 2Zm5.5 10a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
goal:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0m-4.5 0a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0M12 11v2',
tune:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m-7 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
audio:'M11 4 5 9H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
tick:'M5 12l4.5 4.5L19 7',no:'M6 6l12 12M18 6 6 18',yes:'M22 11v1a10 10 0 1 1-6-9m-9 8 4 4 10-10',
help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.83c-1 .5-1 1.17-1 2.17m0 3h.02',
box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5m-9 5v10M8 4l9 5',data:'M4 5a8 3 0 1 0 16 0 8 3 0 1 0-16 0v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0',
more:'M5 12h.01M12 12h.01M19 12h.01',dot:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',down:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
};
const ico=x=>'<svg class="i" aria-hidden="true" viewBox="0 0 24 24"><path d="'+pic[x]+'"/></svg>',act=(a,t,cl='btn',v='',ex='')=>'<button class="'+cl+'" data-act="'+a+'" data-v="'+esc(v)+'" '+ex+'>'+t+'</button>',option=(v,name,current)=>'<option value="'+esc(v)+'" '+(String(v)===String(current)?'selected':'')+'>'+esc(name)+'</option>',highlight=(w,s)=>s.split(rx(w)).map((x,i)=>i%2?'<strong>'+esc(x)+'</strong>':esc(x)).join(''),amt=x=>x>=1000?num(x):x;
const pages={practice:['quiz','每日练习'],test:['test','词汇测评'],library:['book','我的词库'],record:['stats','学习记录']};
const STORE='lexi-ielts-local-v1',fresh=()=>({version:1,plan:{goal:20,scope:'雅思主词库',priority:false,cool:3},history:{},days:{},extras:[],exams:[],exam:null,session:null});
let state=fresh(),page='practice',db,entries,sets,groups,idb=null,storage='memory',ready=false,lastToast,fileMode,pending,examStart=false,book={scope:'全部词汇',filter:'全部',query:'',page:0},temp=null,previousBook,examCursor=0;
const meta=w=>state.history[w]||{n:0,wrong:0,known:false,last:'',seen:0},record=w=>state.history[w]??={n:0,wrong:0,known:false,last:'',seen:0},daily=()=>state.days[day()]??={n:0,ok:0,marked:0,goal:state.plan.goal},mastered=()=>Object.values(state.history).filter(x=>x.known).length;
function warn(t){$('#warn').hidden=!t;$('#warn').textContent=t}
function toast(msg){clearTimeout(lastToast);$('#toast').textContent=msg;$('#toast').className='show';lastToast=setTimeout(()=>$('#toast').className='',2800)}
function modal(title,body){dlg.innerHTML='<div class="between dtop"><h2 id="heading">'+esc(title)+'</h2>'+act('close',ico('no'),'icon','','aria-label="关闭"')+'</div><div class="dcontent">'+body+'</div>';if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
function closeDlg(){if(dlg.open)dlg.close()}
function notifyError(msg){modal('操作未完成','<p class="errorbox">'+esc(msg)+'</p>'+act('close','知道了','btn primary'))}
function save(){
 if(storage==='idb'){
  try{let t=idb.transaction('kv','readwrite');t.objectStore('kv').put(state,'state');t.onabort=()=>warn('本机空间不足，最新修改可能没有保存。请先导出完整备份。');return}catch(e){storage='local'}
 }
 try{localStorage.setItem(STORE,JSON.stringify(state));storage='local'}catch(e){storage='memory';warn('浏览器未允许持久保存。关闭前请在「数据管理」中导出备份。')}
}
async function load(){
 try{const open=indexedDB.open(STORE,1);open.onupgradeneeded=()=>open.result.createObjectStore('kv');
 const read=req=>new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)});
 idb=await read(open);let s=await read(idb.transaction('kv').objectStore('kv').get('state'));if(s)state=s;else try{state=JSON.parse(localStorage.getItem(STORE))||state}catch(e){}
 storage='idb'}catch(e){try{state=JSON.parse(localStorage.getItem(STORE))||state;storage='local'}catch(e){}}
}
function index(){
 db=new Map(SEED.map(([w,topic,level,ipa,rows,tags,spell])=>[w,{w,spell,topic,level,ipa,rows:rows.slice(),tags:[...tags]}]));
 for(const item of state.extras){
  let {word:w,pos,sentence,options,answer}=item;
  if(!db.has(w))db.set(w,{w,topic:'我的更新',level:2,ipa:'',rows:[],tags:[]});
  const z=db.get(w);if(!z.tags.includes('我的更新'))z.tags.push('我的更新');
  z.rows.unshift([pos,sentence,options[answer],'U',options.filter((o,i)=>i!==answer)]);
 }
 entries=[...db.values()];sets=new Map([['全部词汇',entries],['雅思主词库',[]],['雅思核心',[]],['听力高频',[]],['学术词表 AWL',[]],['我的更新',[]]]);groups=Object.create(null);
 for(const z of entries){
  for(const tag of new Set(z.tags)){if(!sets.has(tag))sets.set(tag,[]);sets.get(tag).push(z)}
  for(const [p,s,g,k,opts,category,cost] of z.rows){
   if(k==='M'&&p!=='aux'&&cost<=2){
    const entry=[g,z.w,z.topic,z.level,cost],addTo=key=>(groups[key]??=[]).push(entry);
    addTo(p);if(category)addTo(p+'-'+category);if(z.topic!=='通用词汇')addTo(p+z.topic)
   }
  }
 }
 if(state.plan.scope!=='只练错题'&&!sets.has(state.plan.scope))state.plan.scope='雅思主词库';
}
const spell=w=>db.get(w)?.spell||w;
const scopes=(active,errors=false)=>{
 const list=[...sets],row=([k,a])=>option(k,k+' · '+num(a.length),active);
 return list.slice(0,5).map(row).join('')+(errors?option('只练错题','只练错题 · '+errorList().length,active):'')+row(list[5])+'<optgroup label="按主题练习">'+list.slice(6).filter(([k])=>k!=='学术研究').map(row).join('')+'</optgroup>'
};
function errorList(){return entries.filter(z=>meta(z.w).wrong>0&&!meta(z.w).known).sort((a,b)=>meta(b.w).wrong-meta(a.w).wrong||meta(b.w).last.localeCompare(meta(a.w).last))}
const countNow=()=>daily().n+daily().marked;
function newSession(){return {date:day(),question:null,used:[],extra:0,previous:null}}
function rotateDay(){if(state.session?.date!==day()){state.session=newSession();daily();return true}return false}
function findWord(){
 let s=state.session,p=state.plan,used=new Set(s.used),cut=delDay(day(),Math.max(0,p.cool-1));
 let pool=(p.scope==='只练错题'?errorList():(sets.get(p.scope)||entries)).filter(z=>!meta(z.w).known&&!used.has(z.w)&&(!p.cool||meta(z.w).last<cut));
 
 if(!pool.length)return null;
 if(!Object.keys(state.history).length&&p.scope==='雅思主词库'&&pool.some(z=>z.w==='mitigate'))return db.get('mitigate');
 if(p.priority||p.scope==='只练错题'){
  const wrong=pool.filter(z=>meta(z.w).wrong).sort((a,b)=>meta(b.w).wrong-meta(a.w).wrong||meta(a.w).last.localeCompare(meta(b.w).last));
  if(wrong.length)return wrong[0]
 }
 let updated=pool.filter(z=>meta(z.w).newCtx);if(updated.length)return rnd(updated);
 let unstudied=pool.filter(z=>!meta(z.w).last);
 if(unstudied.length&&Math.random()<.75)pool=unstudied;
 if(Math.random()<.82){let chosen=pool.filter(z=>z.rows[0][3]==='M'&&z.level>1);if(chosen.length)pool=chosen}
 return rnd(pool)
}
const stop=new Set('the a an some of that to or than more by how as where when is are be at do and for with in into on through someone somebody something their you they who what it used one person group place people way make part from usually'.split(' '));
const tokens=s=>new Set(s.toLowerCase().split(/[^a-z]+/).filter(x=>x&&!stop.has(x)).map(x=>x.slice(0,5)));
function alternatives(z,p,g,cat,block=[]){
 const same=groups[p==='aux'?'v':p]||[],related=groups[p+'-'+cat]||[],topic=groups[p+z.topic]||[],pool=same.length>3?same:groups.n,score=[],selected=[],taken=tokens(g),root=z.w.slice(0,5),n=g.split(' ').length;
 for(let i=0;i<Math.min(180,pool.length);i++){
  const bucket=pool.length<=180?pool:(i%3===0&&topic.length>7?topic:i%3===1&&related.length>10?related:pool);
  const [t,w,theme,level,diff]=pool.length<=180?pool[i]:rnd(bucket);
  if(block.includes(w))continue;
  if(t===g||w===z.w||w.startsWith(root)||t.toLowerCase().includes(z.w+' ')||rx(z.w).test(t)||rx(w).test(g))continue;
  const key=tokens(t);
  if([...key].some(k=>taken.has(k)))continue;
  let d=Math.abs(t.split(' ').length-n)*.58+Math.abs(t.length-g.length)*.039+Math.abs(level-z.level)*.42+(z.topic===theme&&theme!=='通用词汇'?-1:0)+diff*2.05+(bucket===related?-1.1:0)+Math.random()*2.6;
  if((/^an? /.test(t)!==/^an? /.test(g))&&p==='n')d+=2;
  score.push([t,d,w])
 }
 let skip=new Set([g]);for(const [t,d,w] of score.sort((a,b)=>a[1]-b[1])){
  if(skip.has(t)||skip.has(w))continue;selected.push(t);skip.add(t);skip.add(w);if(selected.length===3)break
 }
 for(const list of [pool,groups.n]){
  if(selected.length===3)break;for(const [t,w] of list){if(!skip.has(t)&&w!==z.w&&!rx(z.w).test(t)){selected.push(t);skip.add(t);if(selected.length===3)break}}
 }
 return selected
}
function makeQ(z,test=false){
 let st=meta(z.w),idx=test?0:(st.newCtx?0:st.seen%z.rows.length);
 const [pos,sentence,g,src,opts,cat,cost,block,topic]=z.rows[idx],choices=shuffle([g,...(opts||alternatives(z,pos,g,cat,block))]);
 return {w:z.w,pos,sentence,topic:src==='U'?'新增语境':topic||z.topic,choices,key:choices.indexOf(g),choice:null,idx,src};
}
function nextQ(){let s=state.session;if(!s.question&&countNow()<state.plan.goal+s.extra){let z=findWord();if(z)s.question=makeQ(z)}}
function ensure(){rotateDay();let q=state.session.question;if(q&&(!db.has(q.w)||(q.choice===null&&meta(q.w).known)))state.session.question=null;nextQ()}
function status(){$('#status').innerHTML=ico(ready?'yes':'data')+'<span>'+(storage==='memory'?'临时模式':ready?'离线可用':'本地保存')+'</span>';$('#status').title='查看本地数据与离线状态';$('#tools').innerHTML=ico('setting')}
function render(){
 ensure();save();status();
 $('#nav').innerHTML=Object.entries(pages).map(([key,[i,t]])=>act(key,ico(i)+t,page===key?'active':'','',page===key?'aria-current="page"':'')).join('');
 if(page==='practice')practice();else if(page==='library')library();else if(page==='record')stats();else testPage();
}
function go(to){closeDlg();page=to;render();window.scrollTo(0,0)}
function goalChoices(){
 let p=state.plan;return '<div class="chips goals">'+[10,20,30,0].map(n=>act(n?'goal':'custom',n||([10,20,30].includes(p.goal)?'自定':p.goal+' 题'),'chip '+((n===p.goal||(!n&&![10,20,30].includes(p.goal)))?'sel':''),n)).join('')+'</div>'
}
function preferences(small=false){
 const p=state.plan;
 return '<div class="settings">'+(small?'':'<h2 class="row">'+ico('tune')+'练习设置</h2>')+'<div class="label">每日题量</div>'+goalChoices()+'<label class="label" for="'+(small?'mscope':'pscope')+'">练习词库</label><select id="'+(small?'mscope':'pscope')+'" data-change="scope">'+scopes(p.scope,true)+'</select><hr class="sep"><div class="between settingline"><span>高频错题优先</span>'+act('priority','','toggle','','role="switch" aria-label="高频错题优先" aria-checked="'+p.priority+'"')+'</div><div class="between settingline"><span>排除近期练过</span><select class="smallsel" data-change="cool" aria-label="排除最近做过的单词">'+[0,1,3,7,14,30].map(n=>option(n,n?(n===1?'今天':n+' 天内'):'关闭',p.cool)).join('')+'</select></div>'+(small?'<p class="mini">已掌握的单词会自动跳过。排除天数包含今天，优先于错题排序。</p>':'')+'</div>'
}
function side(){
 let d=daily(),n=countNow();return '<aside><section class="panel"><div class="scenery"><svg viewBox="0 0 360 164" aria-hidden="true"><use href="#hill"/></svg><div class="mountain-label"><div class="row">'+ico('goal')+'今日目标</div><strong>'+n+' <small>/ '+state.plan.goal+' 题</small></strong></div></div><div class="triple"><div><b>'+d.ok+'</b><span>答对</span></div><div><b>'+(d.n-d.ok)+'</b><span>答错</span></div><div><b>'+pct(d.ok,d.n)+'</b><span>正确率</span></div></div></section><section class="panel">'+preferences()+act('data','<span class="row">'+ico('data')+' 题库更新与备份</span>'+ico('more'),'update')+'</section></aside>'
}
const speaker=w=>act('speech',ico('audio'),'speak icon',w,'title="朗读单词" aria-label="朗读单词"');
const masterButton=(w,panel=false)=>{let yes=meta(w).known;return act(panel?'mark':'known',ico(yes?'yes':'tick')+(yes?'恢复练习':panel?'标为掌握':'我已掌握'),'row text master '+(yes?'is':''),w)};
function quiz(q,testing=false){
 let s=state.session,z=db.get(q.w),answered=q.choice!==null,done=answered&&!testing,n=testing?state.exam.idx+1:countNow()+Number(!done),total=testing?state.exam.qs.length:state.plan.goal+s.extra,success=q.choice===q.key;
 let head='<div class="between qhead"><div class="row qtitle">'+(testing?'词汇测评':'今日练习')+'<span class="counter"><b>'+nl(n)+'</b> / '+nl(Math.max(n,total))+'</span></div><div class="row">'+(testing?act('pauseTest','暂存退出','text'):masterButton(q.w)+act('settings',ico('tune'),'mobile icon mobileset','','aria-label="练习设置"'))+'</div></div><div class="track"><div style="width:'+Math.min(100,100*n/total)+'%"></div></div>';
 let body='<div class="question"><div class="wordrow row"><h1 class="word" lang="en">'+esc(spell(q.w))+'</h1>'+speaker(q.w)+'</div><div class="meta row wrap"><em>'+esc(q.pos)+'.</em>'+esc(z.ipa)+'<span class="topic">'+esc(q.src==='U'?'新增语境':q.topic||z.topic)+'</span></div><p class="sentence" lang="en">'+highlight(q.w,q.sentence)+'</p><p class="prompt">选择最符合句意的英文释义</p><div class="answers">';
 body+=q.choices.map((o,i)=>{let cl=done?(i===q.key?'right':i===q.choice?'wrong':''):(i===q.choice?'chosen':'');
 return act('answer','<span class="letter icon">'+String.fromCharCode(65+i)+'</span><span lang="en">'+esc(o)+'</span>'+(cl?ico(cl==='wrong'?'no':cl==='chosen'?'dot':'tick'):'<i class="radio"></i>'),'row choice '+cl,i,done?'disabled':'')}).join('')+'</div>';
 if(done)body+='<div role="status" class="between feedback '+(success?'good':'')+'"><span>'+(success?'回答正确':(q.choice===4?'已加入错题':'回答有误')+' · 正确答案 '+String.fromCharCode(65+q.key))+'</span>'+act('detail',z.rows.length>1?'查看其他语境':'查看词条','text accent',q.w)+'</div>';
 body+='<div class="qfoot between"><div class="row testbuttons">'+(testing&&n>1?act('back','上一题','text'):'')+(done?act('speech',ico('audio')+'朗读例句','row text',q.sentence):act('answer',ico('help')+'I don’t know','row unknown '+(q.choice===4?'on':''),4))+'</div>'+act(testing?'testNext':'next',(testing&&n===total?'提交测评':!testing&&n>=total?'查看结果':'下一题')+' <kbd>↵</kbd>','btn next '+(answered?'primary':''),'',answered?'':'disabled')+'</div></div>';
 return '<div class="quiz panel">'+head+body+'</div>'
}
function practice(){
 let q=state.session.question,d=daily(),finished=countNow()>=state.plan.goal+state.session.extra;
 let body=q?quiz(q):'<div class="panel result"><div class="icon symbol">'+ico(finished?'yes':'book')+'</div><h2>'+(finished?'今天的目标完成了':'当前范围内没有可练的词')+'</h2><p class="notes">'+(finished?'今天已完成 '+countNow()+' 题，其中直接标记掌握 '+d.marked+' 词。':'可以更换词库、缩短排除天数，或到词库恢复已掌握的单词。')+'</p><div class="row wrap center">'+(finished?act('extra','再练 10 题','btn primary'):act('settings','调整设置','btn primary'))+act('mistakes','查看错题')+'</div></div>';
 main.innerHTML='<div class="layout"><div>'+body+(q?'<div class="hint row"><kbd>A</kbd>–<kbd>D</kbd> 选择答案 <span></span> <kbd>5</kbd> 不认识 <span></span><kbd>Enter</kbd> 下一题</div>':'')+'<div class="mobilenote"><span>答对 <b>'+d.ok+'</b></span><span>答错 <b>'+(d.n-d.ok)+'</b></span><span>正确率 <b>'+pct(d.ok,d.n)+'</b></span>'+act('settings','练习设置','text accent')+'</div></div>'+side()+'</div>'
}
function touch(q,answer=null){
 let x=record(q.w);x.last=day();x.seen=(q.idx+1)%db.get(q.w).rows.length;x.newCtx=false;
 if(answer!==null){x.n++;if(answer!==q.key)x.wrong++;x.lastOK=answer===q.key}
}
function respond(i){
 if(page==='test'&&state.exam&&examStart){state.exam.qs[state.exam.idx].choice=i;save();testPage();return}
 if(page!=='practice'||rotateDay()){render();return}
 let q=state.session.question;if(!q||q.choice!==null)return;
 q.choice=i;touch(q,i);daily().n++;if(i===q.key)daily().ok++;
 state.session.used.push(q.w);render()
}
function adjust(k,v){
 if(k==='scope'&&state.plan.scope!==v)state.session.used=[];state.plan[k]=v;daily().goal=state.plan.goal;if(k==='goal')state.session.extra=0;
 if(v===0&&k==='cool')state.session.used=[];
 if(k==='scope'&&!state.plan.cool)state.session.used=[];
 if(k!=='goal'||countNow()>=state.plan.goal+state.session.extra)state.session.question=null;
 if(k==='scope'&&countNow()>=state.plan.goal+state.session.extra)state.session.extra=countNow()-state.plan.goal+10;
 render();if(dlg.open)settings();
}
function settings(){modal('练习设置',preferences(true)+act('close','完成','btn primary start'))}
function mark(w,quick=false){
 const x=record(w),s=state.session,q=s.question;x.known=!x.known;
 if(x.known&&q?.w===w){if(q.choice===null&&quick){touch(q);daily().marked++;s.used.push(w)}s.question=null}
 if(!x.known){x.last='';s.used=s.used.filter(a=>a!==w)}
 closeDlg();render();toast(x.known?'已掌握，后续练习将跳过 '+w:'已恢复练习 · '+w)
}
function bookRows(){
 let list=(book.scope==='只练错题'?errorList():sets.get(book.scope)||entries).filter(z=>{
  let h=meta(z.w);
  return (!book.query||z.w.includes(book.query.trim().toLowerCase()))&&({'全部':true,'未练习':!h.n&&!h.known,'错题':h.wrong>0&&!h.known,'已掌握':h.known,'多语境':z.rows.length>1,'已更新':z.tags.includes('我的更新')})[book.filter]
 });
 if(book.filter==='错题')list.sort((a,b)=>meta(b.w).wrong-meta(a.w).wrong);
 else if(book.query)list.sort((a,b)=>a.w.indexOf(book.query.toLowerCase())-b.w.indexOf(book.query.toLowerCase())||a.w.length-b.w.length);
 else list.sort((a,b)=>a.w.localeCompare(b.w));
 let pages=Math.ceil(list.length/35);book.page=Math.max(0,Math.min(pages-1,book.page));
 return '<div class="between" style="margin-top:18px"><div class="mini">共 '+num(list.length)+' 词</div>'+((book.filter==='错题'&&list.length)?act('drill','只练错题','text accent'):'')+'</div>'+(!list.length?'<div class="result mini">没有匹配的单词</div>':list.slice(35*book.page,35*(book.page+1)).map(z=>{const h=meta(z.w);
 return '<div class="item between">'+act('detail','<b>'+esc(spell(z.w))+'</b><span class="tag">'+esc(z.topic)+'</span>'+(h.wrong?' <small class="bad">错 '+h.wrong+' 次</small>':'')+'<span class="mini">'+esc(z.rows[0][0])+'. '+esc(z.rows[0][2])+'</span>','libword',z.w)+masterButton(z.w,true)+'</div>'
 }).join(''))+(pages>1?'<div class="between pager">'+act('turn','上一页','btn',-1,book.page===0?'disabled':'')+'<span class="mini">'+(book.page+1)+' / '+pages+'</span>'+act('turn','下一页','btn',1,book.page===pages-1?'disabled':'')+'</div>':'');
}
function library(){
 main.innerHTML='<div class="between page-top"><div><h1>我的词库</h1><p class="mini">'+num(entries.length)+' 个词条 · '+num(mastered())+' 个已掌握</p></div>'+act('data',ico('data')+'更新与备份')+'</div><div class="panel library"><div class="row searchbar"><input type="search" id="query" class="field" placeholder="搜索英文单词或短语" aria-label="查询词库" value="'+esc(book.query)+'"><select data-change="bookscope" aria-label="词库范围">'+scopes(book.scope)+'</select></div><div class="chips">'+['全部','未练习','错题','已掌握','多语境','已更新'].map(f=>act('filter',f,'chip '+(book.filter===f?'sel':''),f)).join('')+'</div><div id="rows">'+bookRows()+'</div></div>'
}
function detail(w){
 let z=db.get(w),x=meta(w);if(!z)return;
 modal('词条详情','<div class="row wordrow"><h2 class="word">'+esc(spell(z.w))+'</h2>'+speaker(w)+'</div><p class="mini">'+esc(z.ipa)+'　作答 '+x.n+' 次 · 答错 '+x.wrong+' 次</p><div class="two">'+masterButton(w,true)+act('single','导出换题请求','btn',w)+'</div>'+z.rows.map(([p,s,g,k],i)=>'<div class="cardline"><div class="between mini"><span>'+esc(p)+'.　'+(k==='U'?'本地更新':k==='W'?'WordNet':k==='S'?'<a target="_blank" rel="noopener" href="https://simple.wiktionary.org/w/index.php?title='+encodeURIComponent(w)+'&amp;action=history">Simple Wiktionary · 来源</a>':esc(z.topic))+'</span>'+act('speech',ico('audio'),'icon text',s,'aria-label="朗读例句"')+'</div><div class="eg" lang="en">'+highlight(w,s)+'</div><p class="definition" lang="en">'+esc(g)+'</p></div>').join(''))
}
function stats(){
 let days=Object.entries(state.days),h=Object.values(state.history),n=h.reduce((a,x)=>a+x.n,0),err=h.reduce((a,x)=>a+x.wrong,0),wrong=errorList(),range=Array.from({length:7},(_,i)=>delDay(day(),6-i)),vals=range.map(k=>state.days[k]?.n||0),max=Math.max(1,...vals);
 main.innerHTML='<div class="page-top between"><h1>学习记录</h1>'+act('backup','导出备份')+'</div><div class="stack"><section class="stats">'+[['累计作答',num(n)],['答题正确率',pct(n-err,n)],['已掌握',num(mastered())],['待复习错词',num(wrong.length)]].map(([k,v])=>'<div class="panel stat"><span class="mini">'+k+'</span><b>'+v+'</b></div>').join('')+'</section><section class="panel content"><h3>近 7 天练习</h3><p class="mini">每天的答题数，直接标记为已掌握的词单独计入每日目标。</p><div class="spark">'+range.map((k,i)=>'<div class="bar"><span>'+vals[i]+'</span><i style="height:'+Math.max(3,Math.round(115*vals[i]/max))+'px"></i><span>'+(i===6?'今天':k.slice(5).replace('-','/'))+'</span></div>').join('')+'</div></section><section class="panel content"><div class="between"><h3>高频错题</h3>'+act('mistakes','全部错题','text accent')+'</div>'+(wrong.length?wrong.slice(0,8).map(z=>'<div class="between item">'+act('detail',esc(z.w),'text accent',z.w)+'<span class="mini">'+meta(z.w).n+' 次作答　<span class="bad">错 '+meta(z.w).wrong+' 次</span></span></div>').join(''):'<p class="notes">答错或选择 I don’t know 的单词会收录在这里。</p>')+'</section><section class="panel content"><div class="between"><h3>词汇测评记录</h3>'+act('test','进入测评','text accent')+'</div>'+(state.exams.map((x,i)=>'<div class="between item"><span>'+esc(x.date)+'</span><span class="mini">'+x.ok+' / '+x.n+' · 约 '+num(x.estimate)+' 词</span>'+act('report','详情','text accent',i)+'</div>').join('')||'<p class="mini">完成一次测评后，这里会保存估算结果。</p>')+'</section></div>'
}
function startTest(){
 let sample=shuffle(sets.get('雅思主词库').slice()).slice(0,100);
 state.exam={idx:0,total:sets.get('雅思主词库').length,qs:sample.map(z=>makeQ(z,true))};examStart=true;render()
}
function submitTest(){
 let e=state.exam,miss=e.qs.filter(q=>q.choice!==q.key),n=e.qs.length,ok=n-miss.length,estimate=Math.round(e.total*ok/n);
 for(let q of e.qs){let x=record(q.w);x.n++;if(q.key!==q.choice)x.wrong++;x.last=day();x.lastOK=q.choice===q.key}
 if(state.session.question?.choice===null&&e.qs.some(q=>q.w===state.session.question.w))state.session.question=null;
 state.exams.unshift({date:day(),total:e.total,ok,n,estimate,miss:miss.map(q=>q.w)});state.exam=null;examStart=false;render();report(0)
}
function report(i){
 let x=state.exams[i];modal('测评结果 · '+x.date,'<div class="slot">预计能认出 <b class="number">'+num(x.estimate)+' <small style="font-size:16px">/ '+num(x.total)+' 词条</small></b>本次答对 '+x.ok+' / '+x.n+' 题</div><p class="notes">按雅思主词库的随机样本正确率估算，仅供跟踪学习进度。多词义、猜测和重复练习都会影响结果。</p><hr class="sep"><h3>本次未答对的词</h3><div class="chips">'+(x.miss.map(w=>act('detail',esc(w),'chip',w)).join('')||'本次全部答对')+'</div><div class="two">'+act('mistakes','去错题本','btn primary')+act('close','关闭')+'</div>')
}
function testPage(){
 let e=state.exam,total=sets.get('雅思主词库').length;
 if(e&&examStart){main.innerHTML='<div class="fit">'+quiz(e.qs[e.idx],true)+'</div>';return}
 main.innerHTML='<div class="fit stack"><div class="panel result"><div class="icon symbol">'+ico('test')+'</div><h1>雅思词汇量测评</h1><b class="number">100 <small style="font-size:18px">题</small></b><p class="notes">从雅思主词库的 '+num(total)+' 个词条中随机抽取，按样本正确率估算能认出的词条数。<br>测评包含已掌握和近期练过的词，独立于每日练习设置。</p><div class="row center wrap">'+(e?act('resume','继续第 '+(e.idx+1)+' 题','btn primary')+act('restart','重新抽题'):act('startTest','开始测评','btn primary'))+'</div></div><section class="panel content"><h3>如何作答</h3><p class="notes">每题选择最接近句意的英文释义，没有把握可选 I don’t know。提交前可以返回改选，进度自动保留。提交后错题会进入复习记录，不计入每日目标。</p><hr class="sep"><p class="notes">这是本词库的识别量估算，未做猜测校正。结果不能直接换算成雅思分数或英语总词族量。</p></section></div>'
}
function download(name,data,plain=false){
 const href=URL.createObjectURL(new Blob([plain?data:JSON.stringify(data,null,2)],{type:plain?'text/plain;charset=utf-8':'application/json'}));let a=document.createElement('a');a.href=href;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000)
}
function backup(){download('Lexi-Backup-'+day()+'.json',{format:'lexi-backup-v1',date:day(),state})}
function dataPage(){
 const local=location.protocol==='file:';
 modal('题库更新与备份','<h3>本机词库</h3><p class="notes">'+num(entries.length)+' 个词条 · '+num(entries.reduce((a,z)=>a+z.rows.length,0))+' 个语境 · 已导入 '+state.extras.length+' 题</p><div class="slot mini">'+(local?'单文件版，题库已内置。请在同一个浏览器打开同一路径的文件，移动或改名之前先导出备份。':ready?'离线资源已就绪。iPhone 可在 Safari 的共享菜单中选择「添加到主屏幕」，从主屏幕打开并确认离线可用后再断网。':'应用可在本页练习。尚未确认离线缓存，请等到显示「离线可用」再断网，或使用单文件版。')+'</div><h3>换一批例句和选项</h3><p class="notes">导出想更新的单词，把请求文件发给 ChatGPT。收到新题包后导入这里。新语境会优先练习，旧题与掌握状态均保留。</p><div class="two">'+act('request','导出换题请求','btn primary')+act('import','导入新题包')+act('previewSample','试用 20 道城市与出行题','text accent')+'</div><hr class="sep"><h3>学习记录</h3><p class="notes">进度默认保存在本机。换设备前可手动上传到云端或导出完整备份，包含新增题目、设置、练习和测评进度。</p><div class="two">'+act('cloud',ico('cloud')+'云端同步','btn primary')+act('backup','导出完整备份')+act('restore','恢复备份')+'</div><hr class="sep"><div class="between"><h3>词表与出处</h3>'+act('credits','查看来源','text accent')+'</div><p class="mini">主词库参考 Qwerty Learner 的 IELTS 顺序词表，已筛除部分异常词项。另含雅思核心、听力高频和 AWL 学术词表，交叉收录的词共用进度。释义选项在本机组合，个别题可能存在歧义。</p>')
}
function request(){
 modal('导出换题请求','<p class="notes">文件仅包含选中的词和已有语境，不含成绩。建议每次更新 20–50 词。</p><label class="label" for="from">选择单词</label><select id="from">'+[['err','错题优先'],['recent','近期练过'],['current','当前练习词库'],['picked','手动指定']].map(([k,t])=>option(k,t,errorList().length?'err':'current')).join('')+'</select><div id="manual" hidden><label class="label" for="customWords">用英文逗号或换行分隔</label><textarea id="customWords" rows="4" placeholder="yield, address, conduct"></textarea></div><label class="label" for="count">最多导出词数</label><input class="field" id="count" type="number" min="1" max="200" value="30"><div class="two">'+act('sendrequest','导出 JSON','btn primary')+act('data','返回')+'</div><p id="note" class="bad mini"></p>')
}
function sendRequest(w){
 let selected;
 if(w)selected=[w];else{
  let from=$('#from').value,n=Number($('#count').value);
  if(!Number.isInteger(n)||n<1||n>200){$('#note').textContent='请输入 1–200 的整数';return}
  if(from==='picked')selected=[...new Set($('#customWords').value.toLowerCase().split(/[,，;；\n]+/).map(x=>x.trim()).filter(Boolean))].slice(0,n);
  else{
   let candidates=from==='err'?errorList():from==='recent'?entries.filter(z=>meta(z.w).last).sort((a,b)=>meta(b.w).last.localeCompare(meta(a.w).last)):shuffle([...(sets.get(state.plan.scope)||errorList())].filter(z=>!meta(z.w).known));
   selected=candidates.slice(0,n).map(z=>z.w)
  }
  if(!selected.length){$('#note').textContent='没有匹配的词，请换一个范围。';return}
 }
 download('Lexi-Request-'+day()+'.json',{format:'lexi-request-v1',instructions:"请为 words 中每个词编写两个新的雅思风格英英选择题，优先覆盖不同常用义项，避免与 existing 中的句子重复。返回可下载的 UTF-8 JSON 文件，遵循 schemaExample。每题 word 必须与原词一致，sentence 是含原词的完整自然英文句子，pos 使用 n/v/adj/adv 等，options 必须恰好四个不重复的简单英文短释义，难度与长度相近，只有一个符合语境。不要直接使用被考词，动词释义以 to 开头。answer 是从 0 开始的正确答案下标。无需包含 I don't know。",schemaExample:{format:'lexi-pack-v1',name:'语境更新',items:SAMPLE.items.slice(0,1)},words:selected.map(word=>({word,existing:(db.get(word)?.rows||[]).map(r=>({sentence:r[1],meaning:r[2]}))}))});closeDlg();toast('已生成 '+selected.length+' 个词的换题请求')
}
function validate(items){
 if(!Array.isArray(items)||!items.length||items.length>50000)throw Error('题包应含有 1–50,000 个题目。');
 return items.map((r,i)=>{
  let fail=why=>{throw Error('第 '+(i+1)+' 题'+why+'。请检查后重新导入。')};
  if(!r||typeof r.word!=='string'||typeof r.pos!=='string'||typeof r.sentence!=='string')fail('缺少词条、词性或例句');
  let w=r.word.trim().toLowerCase(),p=r.pos.trim().toLowerCase().replace(/\.$/,''),s=r.sentence.trim();
  if(!/^[a-z][a-z .’'\/\-]{0,63}$/.test(w)||!/^([a-z]{1,10})$/.test(p)||['constructor','__proto__'].includes(w))fail('的单词或词性无效');
  if(!rx(w).test(s)||s.length>480||s.length<4||/[<>\u4e00-\u9fff]/.test(s))fail('需要包含完整原词的英文例句');
  if(!Array.isArray(r.options)||r.options.length!==4||r.options.some(x=>typeof x!=='string'||!x.trim()||x.length>250||/[<>\u4e00-\u9fff]/.test(x))||new Set(r.options.map(x=>x.trim().toLowerCase())).size!==4)fail('需要四个不同的英文选项');
  if(!Number.isInteger(r.answer)||r.answer<0||r.answer>3)fail('正确选项应为 0–3 的整数');
  return {word:w,pos:p,sentence:s,options:r.options.map(x=>x.trim()),answer:r.answer};
 })
}
function importJSON(o){
 if(fileMode==='pack'){
  if(o?.format!=='lexi-pack-v1')throw Error('请导入 lexi-pack-v1 格式的新题包，换题请求和完整备份不能用作题包。');
  const seen=new Set(),added=new Set(),updates=[];
  for(let r of validate(o.items)){
   const k=r.word+'|'+r.sentence.toLowerCase();if(seen.has(k)||db.get(r.word)?.rows.some(x=>x[1].toLowerCase()===r.sentence.toLowerCase()))continue;
   seen.add(k);if(!db.has(r.word))added.add(r.word);updates.push(r)
  }
  if(!updates.length)throw Error('这些例句已存在，不需要重复导入。');
  pending={kind:'pack',updates};
  modal('确认更新','<p>新增 '+updates.length+' 个语境，含 '+added.size+' 个新词。已掌握的词不会重新加入练习。</p><div class="slot">'+highlight(updates[0].word,updates[0].sentence)+'</div><p class="notes">导入后可在「我的更新」练习。排除近期练过的设置仍有效。</p><div class="two">'+act('confirm','确认导入','btn primary')+act('close','取消')+'</div>')
 }else{
  if(o?.format!=='lexi-backup-v1')throw Error('请选择由 Lexi 导出的完整备份文件。');
  let t=o.state,validObj=x=>x&&typeof x==='object'&&!Array.isArray(x),int=n=>Number.isSafeInteger(n)&&n>=0;
  if(!validObj(t)||t.version!==1||!validObj(t.history)||!validObj(t.days)||!Array.isArray(t.extras)||!Array.isArray(t.exams)||!validObj(t.plan)||!int(t.plan.goal)||t.plan.goal<1||t.plan.goal>1000||![0,1,3,7,14,30].includes(t.plan.cool)||typeof t.plan.scope!=='string')throw Error('备份版本或练习设置不正确。');
  if(t.extras.length)t.extras=validate(t.extras);
  if(typeof t.plan.priority!=='boolean'||t.exams.some(x=>!x||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)))throw Error('备份格式不正确。');
  const names=new Set([...SEED.map(z=>z[0]),...t.extras.map(z=>z.word)]);
  const isQ=q=>q&&names.has(q.w)&&typeof q.sentence==='string'&&Array.isArray(q.choices)&&q.choices.length===4&&q.choices.every(x=>typeof x==='string')&&int(q.idx)&&int(q.key)&&q.key<4&&(q.choice===null||int(q.choice)&&q.choice<=4);
  if(Object.entries(t.history).some(([w,x])=>!names.has(w)||!x||!int(x.n)||!int(x.wrong)||x.wrong>x.n||!int(x.seen)||typeof x.last!=='string')||Object.entries(t.days).some(([d,x])=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||!x||!int(x.n)||!int(x.ok)||!int(x.marked)||x.ok>x.n)||t.exams.some(x=>!x||!Array.isArray(x.miss)||!x.miss.every(w=>names.has(w))||![x.n,x.ok,x.estimate,x.total].every(int))||(t.exam&&(!Array.isArray(t.exam.qs)||!t.exam.qs.every(isQ)||!int(t.exam.idx)||t.exam.idx>=t.exam.qs.length||!int(t.exam.total)))||(t.session&&(!Array.isArray(t.session.used)||!t.session.used.every(w=>names.has(w))||!int(t.session.extra)||(t.session.question&&!isQ(t.session.question)))))throw Error('备份数据不完整，当前进度没有改变。');
  if(Object.values(t.history).some(x=>typeof x.known!=='boolean')||t.session!=null&&!validObj(t.session)||t.exam!=null&&!validObj(t.exam))throw Error('备份数据不完整，当前进度没有改变。');
  pending={kind:'restore',t};
  modal(fileMode==='cloud'?'从云端恢复':'恢复备份','<p>将用 '+esc(o.date)+' 的备份覆盖本机记录和自定义题目，包括 '+Object.keys(t.history).length+' 个词的学习记录和 '+t.extras.length+' 道新增题。</p><div class="two">'+act('backup','先备份当前数据')+act('confirm','确认恢复','btn primary')+act('close','取消')+'</div>')
 }
}
function commit(){
 if(!pending)return;
 let isPack=pending.kind==='pack';
 if(isPack){
  state.extras.push(...pending.updates.slice().reverse());
  for(let r of pending.updates)record(r.word).newCtx=true;
  if(state.session.question?.choice===null)state.session.question=null;
  }else{state=pending.t;examStart=false;page='practice';book={scope:'全部词汇',filter:'全部',query:'',page:0}}
 pending=null;closeDlg();index();render();toast(isPack?'已合并新题，可在「我的更新」练习':'已恢复备份')
}
function speak(str){
 if(!('speechSynthesis' in window)){toast('设备没有提供朗读功能');return}
 const syn=window.speechSynthesis;syn.cancel();const voices=syn.getVoices().filter(x=>/^en[-_]/.test(x.lang)&&x.localService);
 if(!voices.length){toast('未找到本地英语语音，请在系统中下载英语语音包');return}
 let u=new SpeechSynthesisUtterance(str);u.voice=voices.find(x=>x.lang==='en-US')||voices[0];u.lang=u.voice.lang;u.rate=.89;u.onerror=e=>{if(e.error!=='interrupted'&&e.error!=='canceled')toast('朗读不可用，请检查本机语音包')};syn.speak(u)
}
function newGoal(){
 let goal=Number($('#goal').value);if(!Number.isInteger(goal)||goal<1||goal>1000){$('#goalError').textContent='请输入 1–1000 的整数';return}
 closeDlg();adjust('goal',goal);toast('每日目标已设为 '+goal+' 题')
}
function handler(a,v){
 if(state.session?.date!==day()&&['answer','next','known'].includes(a)&&page==='practice'){render();toast('新一天的练习已开始');return}
 if(pages[a]){if(a==='test')examStart=false;go(a);return}
 switch(a){
 case 'close':closeDlg();break;
 case 'settings':settings();break;
 case 'data':dataPage();break;
 case 'cloud':case 'cloudRegister':case 'cloudLogout':case 'cloudUpload':case 'cloudConfirm':case 'cloudRefresh':case 'cloudLoad':lexiSync.run(a);break;
 case 'priority':adjust('priority',!state.plan.priority);break;
 case 'goal':adjust('goal',Number(v));break;
 case 'custom':modal('自定义每日题量','<label for="goal">每天计划完成几题？</label><input id="goal" type="number" inputmode="numeric" class="field" min="1" max="1000" value="'+state.plan.goal+'"><p id="goalError" class="mini bad"></p><p class="mini">可设为 1–1000 题。从今天起生效，已完成的题目继续计数。</p><div class="two">'+act('setGoal','保存','btn primary')+act('close','取消')+'</div>');$('#goal').select();break;
 case 'setGoal':newGoal();break;
 case 'known':mark(v,true);window.scrollTo(0,0);break;
 case 'mark':mark(v);break;
 case 'speech':speak(v);break;
 case 'answer':respond(Number(v));break;
 case 'next':if(state.session.question&&state.session.question.choice!==null){state.session.question=null;go('practice')}break;
 case 'extra':state.session.extra=countNow()-state.plan.goal+10;go('practice');break;
 case 'turn':book.page+=Number(v);library();window.scrollTo(0,0);break;
 case 'filter':book.filter=v;book.page=0;library();break;
 case 'detail':detail(v);break;
 case 'mistakes':book={scope:'全部词汇',filter:'错题',query:'',page:0};go('library');break;
 case 'drill':state.session.used=[];state.plan.scope='只练错题';state.session.question=null;if(countNow()>=state.plan.goal+state.session.extra)state.session.extra=countNow()-state.plan.goal+10;go('practice');break;
 case 'backup':backup();break;
 case 'previewSample':fileMode='pack';try{importJSON(SAMPLE)}catch(e){notifyError(e.message)}break;
 case 'request':request();break;
 case 'sendrequest':sendRequest();break;
 case 'single':sendRequest(v);break;
 case 'credits':modal('词库来源与许可','<pre>'+esc(CREDITS)+'</pre>');break;
 case 'import':case 'restore':fileMode=a==='import'?'pack':'restore';file.value='';file.click();break;
 case 'confirm':commit();break;
 case 'resume':examStart=true;render();break;
 case 'startTest':closeDlg();startTest();break;
 case 'restart':modal('重新抽题','<p>本次未提交的测评将被替换。已有成绩不受影响。</p><div class="two">'+act('startTest','确认重新开始','btn primary')+act('close','取消')+'</div>');break;
 case 'pauseTest':examStart=false;go('practice');break;
 case 'report':report(Number(v));break;
 case 'back':if(state.exam.idx>0){state.exam.idx--;render()}break;
 case 'testNext':if(state.exam.qs[state.exam.idx].choice!==null){if(state.exam.idx===state.exam.qs.length-1)submitTest();else{state.exam.idx++;render();window.scrollTo(0,0)}}break;
 }
}
document.addEventListener('click',e=>{let b=e.target.closest('[data-act]');if(b&&!b.disabled)handler(b.dataset.act,b.dataset.v)});
document.addEventListener('input',e=>{if(e.target.id==='query'){book.query=e.target.value;book.page=0;$('#rows').innerHTML=bookRows()}});
document.addEventListener('change',e=>{
 const t=e.target;
 if(t.id==='from')$('#manual').hidden=t.value!=='picked';
 switch(t.dataset.change){
 case 'bookscope':book.scope=t.value;book.page=0;library();break;
 case 'scope':adjust('scope',t.value);break;
 case 'cool':adjust('cool',Number(t.value));break
 }
});
file.addEventListener('change',async()=>{if(!file.files?.[0])return;try{let f=file.files[0];if(f.size>22*1024*1024)throw Error('单份文件不能超过 22 MB，请拆分题包。');importJSON(JSON.parse((await f.text()).replace(/^\uFEFF/,'')))}catch(e){pending=null;notifyError(e instanceof SyntaxError?'无法读取此文件，请选择有效的 JSON。':e.message)}});
document.addEventListener('keydown',e=>{
 if(e.altKey||e.metaKey||e.ctrlKey||e.repeat||e.isComposing)return;
 if(dlg.open){if(e.target.id==='goal'&&e.key==='Enter'){e.preventDefault();newGoal()}return}
 if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||!((page==='practice'&&state.session.question)||(page==='test'&&state.exam&&examStart)))return;
 if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();const n=$('.next');if(n&&!n.disabled)n.click()}
 else if(/^[1-5a-d]$/i.test(e.key)){e.preventDefault();respond(/\d/.test(e.key)?Number(e.key)-1:e.key.toLowerCase().charCodeAt(0)-97)}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.session&&rotateDay()){closeDlg();render()}});
async function init(){
 await load();index();render();
 if(window.speechSynthesis)speechSynthesis.getVoices();
 if(location.protocol==='file:'){ready=true;status()}
 else if('serviceWorker'in navigator){
  try{
   const registered=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
   const check=()=>{
     const worker=registered.active;
     if(worker&&worker.state==='activating')worker.addEventListener('statechange',check,{once:true});
     ready=!!worker&&worker.state==='activated'&&registered.scope===new URL('./',location.href).href;
     status();
   };
   navigator.serviceWorker.addEventListener('controllerchange',check);
   const installing=registered.installing;
   if(installing)installing.addEventListener('statechange',check);
   await navigator.serviceWorker.ready;check();
  }catch(e){ready=false;status()}
 }
}
