import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {hasPilotAiAccess,requirePilotAiAccess} from '../server/middleware/pilotAiAccess.ts';

test('pilot access fails closed for empty or missing configuration',()=>{
  assert.equal(hasPilotAiAccess({uid:'approved',emailVerified:true},''),false);
  assert.equal(hasPilotAiAccess(undefined,'approved'),false);
});
test('only explicitly listed verified Firebase identities can use AI',()=>{
  assert.equal(hasPilotAiAccess({uid:'approved',emailVerified:true},'other, approved '),true);
  assert.equal(hasPilotAiAccess({uid:'approved',emailVerified:false},'approved'),false);
  assert.equal(hasPilotAiAccess({uid:'Approved',emailVerified:true},'approved'),false);
  assert.equal(hasPilotAiAccess({uid:'approved-extra',emailVerified:true},'approved'),false);
  assert.equal(hasPilotAiAccess({uid:'other',emailVerified:true},'approved'),false);
});
test('denied request never reaches downstream middleware',()=>{
  let status=0, called=false;
  const res={status(n:number){status=n;return this;},json(){}};
  requirePilotAiAccess({} as any,res as any,()=>{called=true;});
  assert.equal(status,403);
  assert.equal(called,false);
});
test('all identified AI routes have authorization before execution',()=>{
  const source=fs.readFileSync(new URL('../server.ts',import.meta.url),'utf8');
  const paths=['/api/resume/extract','/api/resume/upload','/api/advisor/chat','/api/discovery/proactive','/api/discovery/scheduled-run','/api/discovery/import-url','/api/discovery/parse-text','/api/ai/qualify-job','/api/ai/classify-email','/api/gmail/sync','/api/ai/career-insights','/api/admin/overview','/api/admin/test-models'];
  for(const path of paths){
    const pattern=new RegExp("app\\.(?:post|get)\\(\\s*'"+path+"',\\s*requireAuth,\\s*(?:requirePlatformOwner,\\s*)?requirePilotAiAccess,");
    assert.match(source,pattern,path);
  }
});
