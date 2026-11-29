/* Pure IELTS practice helpers. Matching scores are recall scores, never IELTS bands. */
const WORD_PATTERN = /[A-Za-z]+(?:[’'\-][A-Za-z]+)*|\d+(?:[.,]\d+)*(?:%)?/g;
export const splitParagraphs = text => String(text || '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
export function tokenize(text) {
  const input = String(text || '');
  const result = [];
  let last = 0;
  for (const match of input.matchAll(WORD_PATTERN)) {
    if (match.index > last) result.push({text: input.slice(last, match.index), isWord: false});
    result.push({text: match[0], isWord: true});
    last = match.index + match[0].length;
  }
  if (last < input.length) result.push({text: input.slice(last), isWord: false});
  return result.map((token, index) => ({...token, index, blank: false}));
}
export const wordCount = text => tokenize(text).filter(t => t.isWord).length;
export const normalizeWord = value => String(value ?? '').trim().toLowerCase().replace(/[‘’ʼ＇]/g, "'").replace(/^[^a-z0-9]+|[^a-z0-9%]+$/g, '');
function hash(value) {
  let n = 2166136261;
  for (const character of String(value)) { n ^= character.charCodeAt(0); n = Math.imul(n, 16777619); }
  return n >>> 0;
}
function randomFor(seed) {
  let value = hash(seed);
  return () => { value += 0x6D2B79F5; let t = value; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function makeCloze(text, {rate = 25, seed = 'default', priorityWords = []} = {}) {
  const tokens = tokenize(text);
  const words = tokens.filter(t => t.isWord);
  const boundedRate = Math.max(0, Math.min(100, Number(rate) || 0));
  const count = Math.round(words.length * boundedRate / 100);
  const priority = new Set(priorityWords.map(normalizeWord));
  const chosen = words.map(t => ({...t, rank: hash(`${seed}:${t.index}:${t.text}`), priority: priority.has(normalizeWord(t.text)) ? 0 : 1})).sort((a,b) => a.priority - b.priority || a.rank - b.rank || a.index - b.index).slice(0, count);
  const hidden = new Set(chosen.map(t => t.index));
  const answers = {};
  for (const token of tokens) { token.blank = hidden.has(token.index); if (token.blank) answers[token.index] = token.text; }
  return {tokens, answers, hiddenIndexes: [...hidden].sort((a,b) => a-b), rate: boundedRate, totalWords: words.length, blankCount: count};
}
export function scoreCloze(clozeOrTokens, typedAnswers = {}) {
  const tokens = Array.isArray(clozeOrTokens) ? clozeOrTokens : clozeOrTokens.tokens;
  const blanks = tokens.filter(token => token.blank);
  const wrong = [];
  let correct = 0;
  for (const token of blanks) {
    const actual = String(typedAnswers[token.index] ?? '');
    if (normalizeWord(actual) === normalizeWord(token.text)) correct++;
    else wrong.push({index: token.index, expected: token.text, actual});
  }
  return {score: blanks.length ? correct / blanks.length * 100 : 0, correct, total: blanks.length, wrong, label: '默写匹配率'};
}
export function alignDictation(expectedText, actualText) {
  const expected = tokenize(expectedText).filter(t => t.isWord).map(t => t.text);
  const actual = tokenize(actualText).filter(t => t.isWord).map(t => t.text);
  if (expected.length > 1800 || actual.length > 1800) throw new Error('每次对照最多支持 1800 个词，请分段提交。');
  const n = expected.length, m = actual.length;
  const rows = Array.from({length:n+1}, () => new Uint16Array(m+1));
  for (let i=0; i<=n; i++) rows[i][0] = i;
  for (let j=0; j<=m; j++) rows[0][j] = j;
  const a = expected.map(normalizeWord), b = actual.map(normalizeWord);
  for (let i=1; i<=n; i++) for(let j=1; j<=m; j++) rows[i][j] = Math.min(rows[i-1][j]+1, rows[i][j-1]+1, rows[i-1][j-1]+(a[i-1] === b[j-1] ? 0 : 1));
  let i=n, j=m;
  const operations=[];
  while (i || j) {
    if(i && j && a[i-1] === b[j-1] && rows[i][j] === rows[i-1][j-1]) {operations.push({type:'correct',expected:expected[i-1],actual:actual[j-1],expectedIndex:i-1,actualIndex:j-1});i--;j--;}
    else if (i && j && rows[i][j] === rows[i-1][j-1]+1) {operations.push({type:'replaced',expected:expected[i-1],actual:actual[j-1],expectedIndex:i-1,actualIndex:j-1});i--;j--;}
    else if (i && rows[i][j] === rows[i-1][j]+1) {operations.push({type:'missing',expected:expected[i-1],actual:'',expectedIndex:i-1,actualIndex:null});i--;}
    else {operations.push({type:'extra',expected:'',actual:actual[j-1],expectedIndex:null,actualIndex:j-1});j--;}
  }
  operations.reverse();
  return {score:n ? Math.max(0, (1 - rows[n][m]/n)*100) : (m ? 0 : 100),distance:rows[n][m],total:n,typedTotal:m,operations,errors:operations.filter(op => op.type !== 'correct'),label:'默写匹配率'};
}

const taskTwoTopics = [
  {key:/education|school|university|student|教育|学校/i, topic:'教育', subject:'education', statements:[
    'Some people think secondary schools should devote more time to practical life skills, while others believe academic subjects should remain the main focus. Discuss both views and give your own opinion.',
    'Universities increasingly offer courses online instead of requiring students to attend classes in person. Do the advantages of this development outweigh the disadvantages?',
    'Some people believe that all university students should study a subject outside their main field. To what extent do you agree or disagree?']},
  {key:/technology|internet|computer|digital|科技|技术|网络/i, topic:'科技', subject:'technology', statements:[
    'More people now use digital tools to make everyday decisions. Is this a positive or negative development?',
    'Some people believe governments should teach older adults how to use digital services, while others think families should be responsible. Discuss both views and give your own opinion.',
    'Technology allows many employees to work from home. Do the advantages of this arrangement outweigh the disadvantages?']},
  {key:/environment|energy|climate|pollution|环境|能源/i,topic:'环境',subject:'the environment',statements:[
    'Some people think reducing household waste is mainly the responsibility of individuals, while others believe businesses should take the lead. Discuss both views and give your own opinion.',
    'Many cities encourage residents to use public transport instead of private cars. What problems can this policy create, and how can they be addressed?',
    'Governments should spend more money on protecting natural habitats than on building new tourist facilities. To what extent do you agree or disagree?']},
  {key:/work|job|career|business|employee|工作|职业|经济/i,topic:'工作与经济',subject:'work and business',statements:[
    'Some employees prefer a shorter working week with longer working days. Do the advantages of this arrangement outweigh the disadvantages?',
    'People are changing careers more often than in the past. Why is this happening? Is it a positive or negative development?',
    'Some people think job satisfaction is more important than job security. To what extent do you agree or disagree?']},
  {key:/city|cities|urban|transport|housing|城市|交通|住房/i,topic:'城市与交通',subject:'cities and transport',statements:[
    'Some people believe city centres should have more public green space even if this limits new housing. To what extent do you agree or disagree?',
    'In many large cities, people spend a long time travelling to work. What are the causes of this problem, and what measures could reduce it?',
    'Some people think old industrial buildings should be preserved, while others favour replacing them with modern developments. Discuss both views and give your own opinion.']},
  {key:/health|sport|fitness|健康|体育/i,topic:'健康与运动',subject:'health and sport',statements:[
    'Some people believe public money should be spent on sports facilities for everyone rather than on training elite athletes. To what extent do you agree or disagree?',
    'Many people know the benefits of exercise but do not exercise regularly. Why is this the case, and what can be done to encourage them?',
    'Some people prefer individual sports, while others prefer team sports. Discuss both views and give your own opinion.']},
  {key:/crime|law|prison|punish|犯罪|法律/i,topic:'犯罪与法律',subject:'crime prevention',statements:[
    'Some people think education is more effective than punishment in preventing young people from committing crimes. To what extent do you agree or disagree?',
    'Some people believe minor offenders should do community service instead of going to prison. Discuss the advantages and disadvantages of this approach.',
    'Why do some people repeatedly break traffic laws, and what measures could improve road safety?']},
  {key:/culture|art|music|museum|文化|艺术/i,topic:'文化与艺术',subject:'culture and art',statements:[
    'Some people believe museums should be free for everyone, while others think visitors should pay. Discuss both views and give your own opinion.',
    'Traditional skills are becoming less common in many societies. Why is this happening, and what can be done to preserve them?',
    'Governments should support local artists as well as major cultural institutions. To what extent do you agree or disagree?']},
  {key:/child|family|parent|children|家庭|儿童/i,topic:'家庭与儿童',subject:'children and families',statements:[
    'Some people think children should have more unstructured free time, while others believe organised activities are more beneficial. Discuss both views and give your own opinion.',
    'Children are spending more time indoors than in the past. What are the reasons for this, and how could outdoor activities be encouraged?',
    'Parents should involve children in decisions about family life from an early age. To what extent do you agree or disagree?']},
  {key:/.*/,topic:'社会',subject:'society',statements:[
    'Some people believe success should be measured by personal happiness rather than material wealth. To what extent do you agree or disagree?',
    'In some communities, fewer people know their neighbours than in the past. What are the causes of this change, and what could strengthen community relationships?',
    'Some people believe volunteering should be a regular part of adult life, while others think individuals should decide how to use their free time. Discuss both views and give your own opinion.']}
];
function questionTypeFor(prompt) {
  if(/discuss both/i.test(prompt)) return '双边讨论';
  if(/outweigh/i.test(prompt)) return '利弊权衡';
  if(/agree or disagree/i.test(prompt)) return '观点论证';
  if(/advantages and disadvantages/i.test(prompt)) return '利弊分析';
  return '原因／解决方案';
}
function detectChartType(source) {
  const str = `${source.chart?.type || ''} ${source.questionType || ''} ${source.title || ''} ${source.titleZh || ''}`;
  if(/process|流程|cycle|生命周期/i.test(str)) return 'process';
  if(/map|地图|plan|平面/i.test(str)) return 'map';
  if(/pie|饼/i.test(str)) return 'pie';
  if(/table|表格/i.test(str)) return 'table';
  if(/bar|柱/i.test(str)) return 'bar';
  return 'line';
}
export function generateOfflineTask(source = {}, {seed = Date.now()} = {}) {
  const rand = randomFor(seed);
  const task = Number(source.task) === 1 ? 1 : 2;
  const result = {id:`local-${task}-${hash(seed)}`,task,origin:'local',originLabel:'本地练习题（程序生成，非 AI 出题）',sourceId:source.id || null,createdAt:new Date().toISOString()};
  if (task === 2) {
    const topic = taskTwoTopics.find(t => t.key.test(`${source.topic || ''} ${source.title || ''} ${source.prompt || ''}`));
    const prompt = topic.statements[Math.floor(rand()*topic.statements.length)];
    return {...result,title:`${topic.topic} · 同主题练习`,topic:topic.topic,questionType:questionTypeFor(prompt),prompt:`${prompt}\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience. Write at least 250 words.`};
  }
  const type = detectChartType(source);
  let chart, prompt;
  if(type === 'process') {
    chart={type,title:'How used glass bottles are recycled',stages:[{id:'collect',label:'Collect used bottles'},{id:'sort',label:'Sort by colour'},{id:'wash',label:'Wash with water'},{id:'crush',label:'Crush into pieces'},{id:'melt',label:'Melt in a furnace'},{id:'mould',label:'Mould new bottles'},{id:'inspect',label:'Inspect and package'},{id:'deliver',label:'Deliver to shops'}],connections:[['collect','sort'],['sort','wash'],['wash','crush'],['crush','melt'],['melt','mould'],['mould','inspect'],['inspect','deliver']].map(([from,to])=>({from,to}))};
    prompt='The diagram below shows a simplified process for recycling used glass bottles.';
  } else if(type === 'map') {
    chart={type,title:'Riverside park: 2000 and 2025',maps:[
      {label:'2000',features:[{label:'River',kind:'water',x:0,y:0,w:100,h:12},{label:'Woodland',kind:'green',x:4,y:21,w:32,h:47},{label:'Open grass',kind:'green',x:42,y:20,w:51,h:48},{label:'Footpath',kind:'path',x:3,y:77,w:94,h:7},{label:'Entrance',kind:'building',x:43,y:87,w:15,h:8}]},
      {label:'2025',features:[{label:'River',kind:'water',x:0,y:0,w:100,h:12},{label:'Woodland',kind:'green',x:4,y:21,w:32,h:47},{label:'Playground',kind:'facility',x:42,y:20,w:25,h:27},{label:'Cafe',kind:'building',x:73,y:20,w:20,h:23},{label:'Garden',kind:'green',x:42,y:54,w:51,h:14},{label:'Footpath',kind:'path',x:3,y:77,w:94,h:7},{label:'Entrance',kind:'building',x:43,y:87,w:15,h:8}]}
    ]};
    prompt='The plans below show changes to Riverside park between 2000 and 2025. North is at the top of both plans.';
  } else if(type === 'pie') {
    const shift = 5 * Math.floor(rand()*3);
    chart={type,title:'Household spending in Brookdale',unit:'% of total household spending',labels:['Housing','Food','Transport','Leisure','Other'],series:[{name:'2005',values:[30,25,15,10,20]},{name:'2025',values:[35+shift,20-shift,20,15,10]}]};
    prompt='The charts below show how households in Brookdale allocated their total spending to five categories in 2005 and 2025.';
  } else if(type === 'bar') {
    const delta = 5*Math.floor(rand()*3);
    chart={type,title:'Public transport used for commuting',unit:'% of workers',labels:['Ashford','Brookdale','Creston','Dunley'],series:[{name:'2005',values:[25+delta,40,15,35]},{name:'2025',values:[45+delta,50,30,30]}]};
    prompt='The bar chart below shows the percentage of workers who travelled to work by public transport in four towns in 2005 and 2025.';
  } else if(type === 'table') {
    const delta = 2*Math.floor(rand()*3);
    chart={type,title:'Library visits and membership in three towns, 2025',unit:'Visits: thousands per year; membership: % of residents',labels:['Ashford','Brookdale','Creston'],series:[{name:'Annual visits (thousands)',values:[120+delta,85,160-delta]},{name:'Residents with membership (%)',values:[42,38+delta,55]}]};
    prompt='The table below gives information about annual library visits and the percentage of residents with library membership in three towns in 2025.';
  } else {
    const delta = 5*Math.floor(rand()*4);
    chart={type:'line',title:'Annual visitors to three local attractions',unit:'Thousands of visitors per year',labels:['2000','2005','2010','2015','2020','2025'],series:[{name:'Museum',values:[40+delta,45+delta,55+delta,65+delta,80+delta,100+delta]},{name:'Gallery',values:[80,75,65,60,55,50]},{name:'Garden',values:[20,35,50,70,85,90]}]};
    prompt='The line graph below shows the number of people who visited three local attractions annually between 2000 and 2025.';
  }
  return {...result,title:chart.title,topic:'小作文图表',questionType:type,chart,prompt:`${prompt}\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.`,notes:['虚构练习数据；只根据题目所给信息作答。']};
}
