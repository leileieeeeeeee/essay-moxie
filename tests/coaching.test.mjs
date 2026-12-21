import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAIInput,validateEvaluation,buildEvaluationPrompt,validateBandProbabilities,probabilitySummary} from '../lib/ai-contracts.js';
const essay='Public parks can improve health.';
const input={task:2,prompt:'Should governments invest in parks?',essay,targetBand:9,baselineBand:6.5};
const codes=['TR','CC','LR','GRA'];
const raw={estimatedBand:7,bandRange:[6.5,7.5],evidenceSufficient:true,criteria:codes.map(code=>({code,band:7,comment:'Specific evidence',evidence:[essay]})),summary:'Detailed assessment',strengths:[],priorities:[{type:'logic',original:essay,correction:'Explain access and health.',reason:'Develop the mechanism.'}],coaching:{targetBand:9,baselineBand:6.5,gaps:codes.map(code=>({code,gap:'Difference to target',advice:'Practice this'})),logic:{diagnosis:'Explain the mechanism',steps:['Explain why','Support with an example'],example:'Parks reduce barriers.'},stagePlan:'7 → 7.5 → 9'}};
test('goal settings pass validation and prompt, yet score is independent',()=>{const clean=validateAIInput('evaluate',input);assert.equal(clean.targetBand,9);assert.match(buildEvaluationPrompt(clean),/写作目标 Band 9/);assert.match(buildEvaluationPrompt(clean),/当前自评水平 Band 6.5/);assert.throws(()=>validateAIInput('evaluate',{...input,targetBand:9.5}),/目标/);const high=validateEvaluation(raw,clean);const low=validateEvaluation({...raw,coaching:{...raw.coaching,targetBand:7}},{...clean,targetBand:7});assert.equal(high.estimatedBand,low.estimatedBand);assert.equal(high.coaching.targetBand,9);assert.equal(high.priorities[0].type,'logic');assert.deepEqual(validateEvaluation(high,clean).coaching,high.coaching);assert.throws(()=>validateEvaluation({...raw,coaching:undefined},clean),/目标差距/);});
test('old evaluations remain valid and target is not an official score',()=>{assert.equal(validateEvaluation({...raw,coaching:undefined},{task:2,essay}).estimatedBand,7);assert.throws(()=>validateEvaluation(raw,{...input,targetBand:8}),/不一致/);});

test('valid distributions yield deterministic lower, modal, stretch and target values',()=>{
 const p=Array(19).fill(0);p[12]=2;p[13]=8;p[14]=65;p[15]=20;p[16]=5;
 assert.deepEqual(probabilitySummary(p,7),{mostLikely:7,lowerBand:7,stretchBand:7.5,targetBand:7,targetProbability:90,probabilities:p});
 assert.equal(probabilitySummary(p,8).targetProbability,5);
 assert.equal(probabilitySummary(p,9).targetProbability,0);
 assert.equal(probabilitySummary(p,9).lowerBand,7);
 assert.deepEqual(validateEvaluation({...raw,bandProbabilities:p},input).bandProbabilities,p);
 assert.deepEqual(validateEvaluation(validateEvaluation({...raw,bandProbabilities:p},input),input).bandProbabilities,p);
 assert.match(buildEvaluationPrompt(input),/bandProbabilities 为长度19/);
});
test('invalid and missing distributions never become fabricated percentages',()=>{
 for(const p of [null,[100],Array(19).fill(5),[...Array(18).fill(0),101],[...Array(18).fill(0),100.5]])assert.equal(validateBandProbabilities(p),null);
 assert.equal(validateEvaluation({...raw,bandProbabilities:[100]},input).bandProbabilities,null);
 const p=Array(19).fill(0);p[10]=100;assert.equal(probabilitySummary(p,9).lowerBand,5);
 const task1={...raw,estimatedBand:null,bandRange:null,evidenceSufficient:false,criteria:raw.criteria.map(c=>c.code==='TR'?{...c,code:'TA',band:null}:c),coaching:undefined,bandProbabilities:p};
 assert.equal(validateEvaluation(task1,{task:1,essay}).bandProbabilities,null);
});
test('examiner-profile trial is explicit, legacy unchanged and official score is not accepted as a prompt input',()=>{
 const clean=validateAIInput('evaluate',{...input,scoringProfile:'anchor-v1',officialBand:9});
 const prompt=buildEvaluationPrompt(clean);assert.match(prompt,/EXAMINER PHASE/);assert.match(prompt,/Calibration anchors/);
 assert.equal(clean.officialBand,undefined);assert.ok(prompt.indexOf('EXAMINER PHASE')<prompt.indexOf('【题目】'));assert.ok(prompt.indexOf('【考官概率估分')<prompt.indexOf('【教学设置（仅在独立评分完成后使用）】'));
 assert.doesNotMatch(buildEvaluationPrompt({...input,scoringProfile:'legacy'}),/EXAMINER PHASE/);
 assert.throws(()=>validateAIInput('evaluate',{...input,scoringProfile:'bogus'}),/未知/);
});
test('independent examiner receives no target, reference, notes or coaching request',()=>{
 const clean=validateAIInput('evaluate',{...input,scoringProfile:'examiner-v1',referenceEssay:'REFERENCE_SECRET',sourceNotes:['NOTE_SECRET'],officialBand:9});
 assert.equal(clean.targetBand,undefined);assert.equal(clean.referenceEssay,undefined);
 assert.doesNotMatch(buildEvaluationPrompt(clean),/REFERENCE_SECRET|NOTE_SECRET|写作目标|coaching\"/);
 assert.equal(validateEvaluation({...raw,coaching:undefined},clean).estimatedBand,7);
});
test('teacher is separate and cannot override locked assessment',async()=>{
 const {mergeLockedCoaching}=await import('../lib/ai-contracts.js');
 const lock=validateEvaluation({...raw,coaching:undefined},{task:2,essay});
 const clean=validateAIInput('evaluate',{...input,scoringProfile:'coach-v1',lockedEvaluation:lock});
 const result=mergeLockedCoaching({...raw,estimatedBand:9,criteria:raw.criteria.map(c=>({...c,band:9})),bandProbabilities:Array(19).fill(0)},clean);
 assert.equal(result.estimatedBand,7);assert.deepEqual(result.criteria,lock.criteria);
 assert.equal(result.coaching.targetBand,9);assert.match(buildEvaluationPrompt(clean),/已经锁定/);
});
test('offset fitted on calibration only; preserves probability mass and does not alter raw input',async()=>{
 const {fitBandCalibration,applyBandCalibration}=await import('../lib/ai-contracts.js');
 const fit=fitBandCalibration([{band:5,official:5.5},{band:6,official:7.5}]);
 assert.equal(fit.offset,1);assert.equal(fit.n,2);
 const p=Array(19).fill(0);p[14]=100;
 const result=applyBandCalibration(7,p,fit);
 assert.equal(result.band,8);assert.equal(result.probabilities[15],50);assert.equal(result.probabilities[17],50);assert.equal(p[14],100);assert.equal(fitBandCalibration([]),null);
});
test('segmented calibration fits only designated training rows, keeps scores bounded and monotone',async()=>{
 const {fitSegmentedBandCalibration,applySegmentedBandCalibration}=await import('../lib/ai-contracts.js');
 const train=[[5,5.5],[6,7.5],[4.5,4],[5.5,6.5],[7,8.5],[5.5,5.5],[6.5,7.5]].map(([band,official])=>({band,official}));
 const fit=fitSegmentedBandCalibration(train);
 assert.deepEqual(fit.bins,[{n:2,offset:0},{n:2,offset:.5},{n:3,offset:1.5}]);
 assert.equal(applySegmentedBandCalibration(4.5,fit),4.5);
 assert.equal(applySegmentedBandCalibration(5.5,fit),6);
 assert.equal(applySegmentedBandCalibration(6,fit),7.5);
 assert.equal(applySegmentedBandCalibration(7,fit),8.5);
 assert.equal(applySegmentedBandCalibration(9,fit),9);
 assert.equal(fitSegmentedBandCalibration(train.slice(0,5)),null);
 const scores=Array.from({length:19},(_,i)=>applySegmentedBandCalibration(i/2,fit));
 assert.ok(scores.every((v,i)=>v>=0&&v<=9&&(!i||v>=scores[i-1])));
});
