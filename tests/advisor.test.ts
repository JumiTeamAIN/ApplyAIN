import assert from 'node:assert/strict';
import test from 'node:test';
import {applyAdvisorChange} from '../src/lib/advisorPreferences.ts';
import type {CareerPreferencesMap} from '../src/types/applyain.ts';

const base = {
  compensation:{classification:'preferred',value:{minAmount:null,preferredAmount:120000,currency:'USD'}},
  relocation:{classification:'flexible',value:{openToRelocation:false,notes:'Preserve notes'}},
  educationCompleted:{classification:'flexible',value:{highestLevel:'Associate degree',fields:[]}},
  excludedEmployers:{classification:'required',value:['Existing employer']},
  targetJobTitles:{classification:'preferred',value:['Operations Manager']},
} as CareerPreferencesMap;

test('salary change preserves target and unrelated restrictions',()=>{
  const next=applyAdvisorChange(base,{field:'minimumSalary',value:'100000',classification:'required'});
  assert.equal(next.compensation.value.minAmount,100000);
  assert.equal(next.compensation.value.preferredAmount,120000);
  assert.deepEqual(next.educationCompleted,base.educationCompleted);
  assert.equal(base.compensation.value.minAmount,null);
});
test('relocation preserves notes and does not mutate geography',()=>{
  const next=applyAdvisorChange(base,{field:'relocation',value:'true',classification:'flexible'});
  assert.equal(next.relocation.value.openToRelocation,true);
  assert.equal(next.relocation.value.notes,'Preserve notes');
});
test('employer exclusions append and deduplicate',()=>{
  const next=applyAdvisorChange(base,{field:'excludedEmployers',value:'New employer, Existing employer',classification:'required'});
  assert.deepEqual(next.excludedEmployers.value,['Existing employer','New employer']);
});
test('reject unsupported fields and invalid values',()=>{
  assert.throws(()=>applyAdvisorChange(base,{field:'ownerId',value:'another-user',classification:'required'}));
  assert.throws(()=>applyAdvisorChange(base,{field:'minimumSalary',value:'NaN',classification:'required'}));
  assert.throws(()=>applyAdvisorChange(base,{field:'relocation',value:'perhaps',classification:'flexible'}));
});
