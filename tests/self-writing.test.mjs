import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {validateAIInput,buildEvaluationPrompt} from '../lib/ai-contracts.js';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8');
test('recall displays original question and puts independent writing after 100%',()=>{
 const c=vm.createContext({icon:()=>"",recallKey:()=> 'key',getScopeText:()=> 'Model',currentClozeKey:'key',currentCloze:{tokens:[],blankCount:0},draftFor:()=>({}),rate:100,fullMode:true,scope:'all',hint:false,busy:null,recallResult:null,esc:s=>s,button:(a,t)=>`<button data-action="${a}">${t}</button>`,promptPanel:()=>'<div>Original chart and question</div>'});
 vm.runInContext(source.split('\n').find(l=>l.startsWith('function renderRecall(')),c);
 const html=c.renderRecall({modelAvailable:true,paragraphs:['Model']});assert(html.includes('Original chart and question'));assert(html.indexOf('100%')<html.indexOf('我自己写'));
});
test('reference survives input validation and coaching separates reasoning from copying',()=>{
 const clean=validateAIInput('evaluate',{task:2,prompt:'Discuss education.',essay:'Students learn by doing.',referenceEssay:'A reference argument.',referenceComplete:false});
 assert.equal(clean.referenceEssay,'A reference argument.');const prompt=buildEvaluationPrompt(clean);assert(prompt.includes('A reference argument.'));assert(prompt.includes('论证链'));assert(prompt.includes('不完整'));assert(prompt.includes('不同但合理'));
});
