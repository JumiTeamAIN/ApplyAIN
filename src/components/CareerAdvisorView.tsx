import React, {useState} from 'react';
import {Sparkles, Send, Check, Compass} from 'lucide-react';
import type {CandidateProfile, CareerPreferencesMap} from '../types/applyain';
import {apiPostJson} from '../lib/apiClient';
import {applyAdvisorChange, type AdvisorReply} from '../lib/advisorPreferences';

type Message = {role:'user'|'assistant';text:string};
interface Props {
  profile: CandidateProfile;
  preferences: CareerPreferencesMap;
  isDemoMode: boolean;
  isSignedIn: boolean;
  onSave: (preferences:CareerPreferencesMap)=>Promise<void>;
  onDiscover: ()=>void;
}
export function CareerAdvisorView({profile,preferences,isDemoMode,isSignedIn,onSave,onDiscover}:Props) {
  const [messages,setMessages]=useState<Message[]>([]);
  const [input,setInput]=useState('');
  const [pending,setPending]=useState<AdvisorReply|null>(null);
  const [selected,setSelected]=useState<number[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [searchSuggested,setSearchSuggested]=useState(false);
  const enabled=isSignedIn&&!isDemoMode;
  const send=async (e:React.FormEvent)=>{
    e.preventDefault();
    if(!enabled||busy||!input.trim()||pending)return;
    const message=input.trim();
    setInput('');setBusy(true);setError('');setNotice('');setSearchSuggested(false);
    setMessages(old=>[...old,{role:'user',text:message}]);
    try {
      const reply=await apiPostJson<AdvisorReply>('/api/advisor/chat',{
        message,history:messages.slice(-12),preferences,
        careerContext:{headline:profile.headline,verificationStatus:profile.verificationStatus,
          skills:[...profile.technicalSkills,...profile.transferableSkills].slice(0,50),
          roles:profile.employmentHistory.map(e=>({title:e.title,highlights:e.highlights.slice(0,4)})).slice(0,12),
          education:profile.education.map(e=>({degree:e.degree,fieldOfStudy:e.fieldOfStudy})),
          certifications:profile.certifications,projects:profile.projects.map(p=>({name:p.name,summary:p.summary})).slice(0,8)}
      });
      if(typeof reply.reply!=='string'||!Array.isArray(reply.changes)||typeof reply.suggestSearch!=='boolean')throw new Error('Unexpected advisor response.');
      // Validate all proposed changes before displaying any confirmation controls.
      reply.changes.reduce(applyAdvisorChange,preferences);
      setMessages(old=>[...old,{role:'assistant',text:reply.reply}]);
      if(reply.changes.length){setPending(reply);setSelected(reply.changes.map((_,i)=>i));}
      setSearchSuggested(reply.suggestSearch);
    } catch(e) {setError(e instanceof Error?e.message:'Advisor unavailable.');setInput(message);}
    finally {setBusy(false);}
  };
  const approve=async()=>{
    if(!enabled||busy||!pending||!selected.length)return;
    setBusy(true);setError('');setNotice('');
    try {
      const next=pending.changes.filter((_,i)=>selected.includes(i)).reduce(applyAdvisorChange,preferences);
      await onSave(next);
      setMessages(old=>[...old,{role:'assistant',text:'Your selected preference changes were saved. Other settings are unchanged unless listed in the proposal.'}]);
      setPending(null);setSelected([]);setNotice('Career preferences saved.');
    } catch(e){setError(e instanceof Error?e.message:'Could not save preferences.');}
    finally{setBusy(false);}
  };
  const dismiss=()=>{setPending(null);setSelected([]);setNotice('Proposal dismissed. No preferences changed.');};
  return <div className="max-w-4xl mx-auto space-y-5">
    <header><h2 className="text-2xl font-bold flex items-center gap-2"><Sparkles className="w-6 h-6 text-blue-600"/> AI Career Advisor</h2>
      <p className="text-sm text-slate-600 mt-1">Tell us what you want to do next. Review and approve changes before they affect your job search.</p></header>
    {!enabled&&<div className="bg-amber-50 border border-amber-200 p-3 rounded-lg text-sm">Sign in and switch to Live Workspace to converse with the AI. No live requests are made in demonstration mode.</div>}
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="text-sm text-slate-700">What would your ideal next job look like? Tell me about roles, salary, relocation, education limits or responsibilities you want to avoid.</div>
      {!messages.length&&<div className="flex flex-wrap gap-2">{['I want to change careers into AI enablement.','I am open to relocation and want at least $100,000.','I do not have a bachelor’s degree.'].map(s=><button key={s} type="button" disabled={!enabled} onClick={()=>setInput(s)} className="border rounded-lg px-3 py-2 text-xs text-blue-700 disabled:opacity-50">{s}</button>)}</div>}
      {messages.map((m,i)=><div key={i} className={'p-3 rounded-lg whitespace-pre-wrap text-sm '+(m.role==='user'?'bg-blue-50 ml-8':'bg-slate-50 mr-8')}><div className="text-xs font-semibold mb-1">{m.role==='user'?'You':'ApplyAIN'}</div>{m.text}</div>)}
      {pending&&<div className="border border-blue-200 rounded-lg p-4 space-y-3"><h3 className="font-semibold">Review proposed changes</h3><p className="text-xs text-slate-600">Select changes to save. List changes replace existing lists unless they are exclusions, which are appended.</p>
        {pending.changes.map((c,i)=><label key={i} className="flex gap-2 items-start text-sm"><input type="checkbox" disabled={busy} checked={selected.includes(i)} onChange={e=>setSelected(old=>e.target.checked?[...old,i]:old.filter(x=>x!==i))}/><span><strong>{c.field.replace(/([A-Z])/g,' $1')}</strong>: {c.value} ({c.classification})</span></label>)}
        <div className="flex gap-2"><button type="button" disabled={busy||!selected.length} onClick={()=>void approve()} className="bg-blue-600 text-white rounded-lg px-3 py-2 text-sm disabled:opacity-50"><Check className="inline w-4 h-4"/> Save selected changes</button><button type="button" disabled={busy} onClick={dismiss} className="border rounded-lg px-3 py-2 text-sm">Dismiss</button></div>
      </div>}
      {error&&<div role="alert" className="bg-red-50 text-red-800 p-3 rounded text-sm">{error}</div>}
      {notice&&<div role="status" className="text-emerald-700 text-sm">{notice}</div>}
      {busy&&<div role="status" className="text-sm text-slate-500">Processing…</div>}
      <form onSubmit={send} className="flex gap-2 items-end"><textarea aria-label="Message Career Advisor" rows={3} maxLength={4000} value={input} onChange={e=>setInput(e.target.value)} disabled={!enabled||busy||!!pending} placeholder="Describe your career preferences or ask a question…" className="flex-1 min-w-0 border rounded-lg p-3 text-sm"/><button disabled={!enabled||busy||!!pending||!input.trim()} className="bg-blue-600 text-white rounded-lg p-3 disabled:opacity-50" aria-label="Send message"><Send className="w-5 h-5"/></button></form>
      <div className="flex justify-between items-center gap-3"><span className="text-xs text-slate-500">Chat history is kept only while this page is open. Approved preferences persist.</span><button disabled={!enabled||busy||!!pending} type="button" onClick={onDiscover} className="border rounded-lg px-3 py-2 text-sm text-blue-700 disabled:opacity-50"><Compass className="inline w-4 h-4"/> {searchSuggested?'Continue to job search':'Job Discovery'}</button></div>
    </div>
  </div>;
}
