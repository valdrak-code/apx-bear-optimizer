const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const [mode='test', ...ids] = process.argv.slice(2);
const read = path => execFileSync('git',['show',path],{encoding:'utf8'});
const cases = [
  [100000,100000,100000,6,110000],
  [127472,138697,196250,4,70000],
  [325056,262874,468796,6,110000],
  [0,0,0,6,110000,0], [3,3,144,3,40000,0],
  [1,500000,100000,5,105000], [500000,100000,500000,4,100000,0],
  [1000000,1200000,2000000,3,40000], [9600,19200,67200,3,40000,0],
  [9600,19200,67199,3,40000,0], [100000,0,500000,5,65000,32000],
  [100000,500000,0,4,50000], [100000,100000,100000,4,70000]
];
let seed = 250;
function random(){ seed = (Math.imul(seed,1664525)+1013904223)>>>0; return 100000+seed%400001; }
for(const [i,cap] of [40,50,60,65,70,75,80,85,90,100,105,110].entries())
  cases.push([random(),random(),random(),3+i%4,cap*1000,i%3===1?0:random()]);
const reference = mode==='reference';
const source = reference ? read('292e54c:app.js').split('function gradeFromScore')[0]
  : mode==='before' ? read('9805202:optimizer-worker.js') : fs.readFileSync('optimizer-worker.js','utf8');
const analyze = reference && Function('document','window',source+'; return analyze')({getElementById(){}},{location:{search:'?dev=1'}});
const worker = {};
if(!reference) Function('self',source)(worker);
function baseline(input){
  const {recommended,maxMarchSetup,allCandidates:pool} = analyze(input);
  let bestByRatio = null;
  for(const c of pool) {
    if(recommended && c.comp.ratio <= .9 && c.comp.ratio > recommended.comp.ratio + .03 &&
       (!bestByRatio || c.comp.ratio > bestByRatio.comp.ratio)) bestByRatio=c;
  }
  pool.sort((a,b)=>b.score-a.score);
  return {recommended,maxMarchSetup,bestByRatio,allCandidates:pool.slice(0,12),candidateCount:pool.length,
    rejectedCount:pool.filter(c=>c.belowFloor).length};
}
const file='tests/production.json';
if(reference) assert.equal(ids.length,0,'Regenerate the entire production suite');
const expected=reference?{}:JSON.parse(fs.existsSync(file)?fs.readFileSync(file):'{}');
for(const id of ids.length?ids:cases.keys()){
  const [infantry,cavalry,archers,maxMarches,cap,leaderSize=100000]=cases[id];
  const input={troops:{infantry,cavalry,archers},maxMarches,cap,includeLeader:false,leaderSize,strategy:'joiners'};
  if(mode==='reverse') Object.assign(input,{includeLeader:true,strategy:'leader'});
  const start=performance.now();
  let reply;
  worker.postMessage=data=>{reply=data};
  if(!reference) worker.onmessage({data:input});
  if(reply?.error) throw Error(reply.error);
  const hashes=[];
  for(const includeLeader of [false,true]){
    const config={...input,includeLeader,strategy:includeLeader?'leader':'joiners'};
    const result=reference?baseline(config):new Map(reply.entries).get(JSON.stringify(config));
    const {recommended,maxMarchSetup,bestByRatio,allCandidates,candidateCount,rejectedCount}=result;
    hashes.push(createHash('sha256').update(JSON.stringify({recommended,maxMarchSetup,bestByRatio,allCandidates,candidateCount,rejectedCount})).digest('hex'));
  }
  console.log(id,Math.round(performance.now()-start),process.resourceUsage().maxRSS,reply?.entries[0][1].candidateCount,JSON.stringify(reply||{}).length);
  if(reference) expected[id]=hashes;
  if(mode==='test' || mode==='reverse') assert.deepEqual(hashes,expected[id],String(id));
}
if(reference) fs.writeFileSync(file,JSON.stringify(expected,null,2)+'\n');
