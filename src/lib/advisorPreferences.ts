import type { CareerPreferencesMap, PreferenceClassification } from '../types/applyain';

export type AdvisorChange = { field: string; value: string; classification: string };
export type AdvisorReply = { reply: string; changes: AdvisorChange[]; suggestSearch: boolean };
const allowed = new Set(['targetJobTitles','desiredFunctions','minimumSalary','preferredSalary','relocation','education','workArrangements','excludedResponsibilities','excludedEmployers','location','employmentTypes']);
const classifications = new Set(['required','preferred','flexible']);
export function applyAdvisorChange(p: CareerPreferencesMap, c: AdvisorChange): CareerPreferencesMap {
  if (!c || !allowed.has(c.field) || typeof c.value !== 'string' || c.value.length > 1500 || !classifications.has(c.classification)) throw new Error('Unsupported preference proposal.');
  const classification = c.classification as PreferenceClassification;
  const value = c.value.trim();
  if (!value) throw new Error('Empty preference proposal.');
  const list = [...new Set(value.split(/[,\n]/).map(s => s.trim()).filter(Boolean))].slice(0,30);
  switch(c.field) {
    case 'targetJobTitles': return {...p,targetJobTitles:{classification,value:list}};
    case 'desiredFunctions': return {...p,desiredFunctions:{classification,value:list}};
    case 'minimumSalary':
    case 'preferredSalary': {
      const amount = Number(value);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) throw new Error('Invalid annual salary.');
      return {...p,compensation:{classification,value:{...p.compensation.value,[c.field === 'minimumSalary' ? 'minAmount' : 'preferredAmount']:amount}}};
    }
    case 'relocation':
      if (!['true','false'].includes(value)) throw new Error('Invalid relocation preference.');
      return {...p,relocation:{classification,value:{...p.relocation.value,openToRelocation:value==='true'}}};
    case 'education': return {...p,educationCompleted:{classification,value:{...p.educationCompleted.value,highestLevel:value}}};
    case 'location': return {...p,geographicLocation:{classification,value:{...p.geographicLocation.value,cityRegion:value}}};
    case 'workArrangements': {
      if (!list.every(x=>['Remote','Hybrid','On-site'].includes(x))) throw new Error('Invalid work arrangement.');
      return {...p,workArrangements:{classification,value:list as CareerPreferencesMap['workArrangements']['value']}};
    }
    case 'employmentTypes': {
      if (!list.every(x=>['Full-time','Part-time','Contract','Advisory'].includes(x))) throw new Error('Invalid employment type.');
      return {...p,employmentTypes:{classification,value:list as CareerPreferencesMap['employmentTypes']['value']}};
    }
    case 'excludedResponsibilities': return {...p,responsibilities:{classification,value:{...p.responsibilities.value,excluded:[...new Set([...p.responsibilities.value.excluded,...list])]}}};
    case 'excludedEmployers': return {...p,excludedEmployers:{classification,value:[...new Set([...p.excludedEmployers.value,...list])]}};
    default: throw new Error('Unsupported preference.');
  }
}
