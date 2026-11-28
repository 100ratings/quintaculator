const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createUpdater, compareVersions} = require('./NativeUpdates.js');
function setup(version, handler) {
  const calls=[], states=[];
  const updater = createUpdater({current:version, request:async p=>{calls.push(p);return handler(p)},onState:s=>states.push(s)});
  return {updater,calls,states};
}
test('startup auto-applies newer verified release',async()=>{
  const x=setup('1.0.0',()=>({version:'1.1.0'}));
  assert.equal(await x.updater.checkUpdates(true,false),true);
  assert.deepEqual(x.calls,[{op:'check',manual:false},{op:'apply'}]);
  assert.equal(x.states.at(-1).version,'1.1.0');
});
test('manual check only checks, button applies',async()=>{
  const x=setup('1.0.0',()=>({version:'1.0.1'}));
  await x.updater.checkUpdates(false,true);
  assert.deepEqual(x.calls,[{op:'check',manual:true}]);
  assert.equal(x.states.at(-1).canUpdate,true);
  assert.equal(await x.updater.updateApp(),true);
});
test('offline leaves installed version available',async()=>{
  const x=setup('2.1.0',()=>{throw Error('offline')});
  await x.updater.checkUpdates(true,false);
  assert.equal(x.states.at(-1).version,'2.1.0');
  assert.equal(x.states.at(-1).canCheck,true);
  assert.equal(x.states.at(-1).canUpdate,false);
});
test('failed download preserves previous release and allows retry',async()=>{
  let fail=true;
  const x=setup('1.0.0',p=>{if(p.op==='apply' && fail)throw Error('partial');return {version:'1.1.0'}});
  assert.equal(await x.updater.checkUpdates(true,false),false);
  assert.equal(x.states.at(-1).version,'1.0.0');
  assert.equal(x.states.at(-1).canUpdate,true);
  fail=false;
  assert.equal(await x.updater.updateApp(),true);
  assert.equal(x.states.at(-1).version,'1.1.0');
});
test('no update on same or older version',async()=>{
  for(const remote of ['1.2.0','1.1.9']){
    const x=setup('1.2.0',()=>({version:remote}));
    await x.updater.checkUpdates(true,false);
    assert.equal(x.calls.length,1);
    assert.equal(x.states.at(-1).canUpdate,false);
  }
  assert.equal(compareVersions('1.10.0','1.9.0'),1);
});
