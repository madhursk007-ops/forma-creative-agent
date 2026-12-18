import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Image as ImageIcon, LoaderCircle, Plus, Sparkles, WandSparkles, X } from 'lucide-react';

type Artifact = { id?: string; revision?: number; files?: { url?: string; mime_type?: string; role?: string }[]; [key: string]: unknown };
type Pending = { input_request_id?: string; id?: string; kind?: string; questions?: { id?: string; question_id?: string; text?: string; prompt?: string; multiple?: boolean; allow_text?: boolean; options?: { id?: string; option_id?: string; label?: string; text?: string }[] }[]; [key: string]: unknown };
type Snapshot = { id?: string; status?: string; output_text?: string; artifacts?: Artifact[]; pending_inputs?: Pending[]; error?: unknown; fal?: { conversation_id?: string; phase?: string; sequence_number?: number } };
type Message = { role: 'user' | 'assistant'; text: string; artifacts?: Artifact[]; pending?: Pending[]; status?: string };

export default function App() {
  const [messages, setMessages] = useState<Message[]>([{ role: 'assistant', text: 'I’m Forma, your creative partner. Describe what you want to make. I’ll ask for missing details, then create and refine it with you.' }]);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState('');
  const [responseId, setResponseId] = useState('');
  const [notice, setNotice] = useState('');
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  async function runAgent(text: string) {
    if (!text.trim() || busy) return;
    setMessages(m => [...m, { role: 'user', text }, { role: 'assistant', text: 'Connecting to the creative agent…', status: 'Working' }]);
    setPrompt(''); setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/agent/stream', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input: text, conversationId: conversationId || undefined }) });
      if (!response.ok || !response.body) { const e = await response.json().catch(() => ({})); throw new Error(e.error || `Request failed (${response.status})`); }
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
      while (true) {
        const { value, done } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n'); buffer = chunks.pop() || '';
        for (const chunk of chunks) {
          const event = chunk.match(/^event: (.+)$/m)?.[1]; const data = chunk.match(/^data: (.+)$/m)?.[1]; if (!data) continue;
          const payload = JSON.parse(data);
          if (event === 'error') throw new Error(payload.error || 'Agent failed.');
          if (event === 'snapshot') {
            const s = payload as Snapshot; if (s.fal?.conversation_id) setConversationId(s.fal.conversation_id); if (s.id) setResponseId(s.id);
            setMessages(m => { const next = [...m]; next[next.length - 1] = { role: 'assistant', text: s.output_text || (s.fal?.phase === 'waiting_for_input' ? 'I need a little more information.' : 'Working on your creative…'), artifacts: s.artifacts || [], pending: s.pending_inputs || [], status: s.fal?.phase || s.status }; return next; });
          }
        }
      }
    } catch (e) { setMessages(m => [...m, { role: 'assistant', text: e instanceof Error ? e.message : 'Something went wrong.' }]); }
    finally { setBusy(false); }
  }

  async function resumeAgent() {
    if (!responseId) return;
    const response = await fetch(`/api/agent/resume/${encodeURIComponent(responseId)}`);
    if (!response.ok || !response.body) { const e = await response.json().catch(() => ({})); throw new Error(e.error || 'Could not resume response.'); }
    const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    while (true) { const { value, done } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true }); const chunks = buffer.split('\n\n'); buffer = chunks.pop() || ''; for (const chunk of chunks) { const event = chunk.match(/^event: (.+)$/m)?.[1]; const data = chunk.match(/^data: (.+)$/m)?.[1]; if (!data) continue; const payload = JSON.parse(data); if (event === 'error') throw new Error(payload.error); if (event === 'snapshot') { const s = payload as Snapshot; if (s.fal?.conversation_id) setConversationId(s.fal.conversation_id); setMessages(m => { const next = [...m]; const last = next[next.length - 1]; if (last.role === 'assistant') next[next.length - 1] = { ...last, text: s.output_text || 'Working on your creative…', artifacts: s.artifacts || [], pending: s.pending_inputs || [], status: s.fal?.phase || s.status }; return next; }); } } }
  }

  async function submitAnswers(pending: Pending, values: Record<string, { selected: string[]; text: string }>) {
    const response = responseId; const inputRequestId = pending.input_request_id || pending.id;
    if (!response || !inputRequestId) return setNotice('Missing response or input request ID. Refresh the conversation and retry.');
    const questions = pending.questions || [];
    if (!questions.length) return setNotice('The agent did not provide any answerable questions. Please retry the request.');
    const answers = questions.map(q => { const id = q.question_id || q.id || ''; const value = values[id] || { selected: [], text: '' }; return { question_id: id, selected_option_ids: value.selected, text: value.text.trim() }; });
    const incomplete = answers.some(a => !a.question_id || (!a.selected_option_ids.length && !a.text));
    if (incomplete) return setNotice('Answer every question by selecting an option or entering text before submitting.');
    setBusy(true); setNotice('');
    try { const r = await fetch('/api/agent/answer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ responseId: response, inputRequestId, answers }) }); const data = await r.json(); if (!r.ok) throw new Error(data.error); await resumeAgent(); setBusy(false); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Could not submit answers.'); setBusy(false); }
  }

  async function approval(pending: Pending, decision: 'approve' | 'reject') {
    const inputRequestId = pending.input_request_id || pending.id;
    if (!responseId || !inputRequestId) return setNotice('Missing approval identifiers.');
    setBusy(true);
    try { const r = await fetch('/api/agent/approval', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ responseId, inputRequestId, decision }) }); const d = await r.json(); if (!r.ok) throw new Error(d.error); await resumeAgent(); setBusy(false); }
    catch (e) { setNotice(e instanceof Error ? e.message : 'Approval failed.'); setBusy(false); }
  }

  return <main className="shell">
    <aside className="sidebar"><div className="brand"><div className="brand-mark"><WandSparkles size={19}/></div><span>forma</span><span className="beta">BETA</span></div><button className="new-chat" onClick={() => { setMessages([{ role: 'assistant', text: 'New canvas. What should we create?' }]); setConversationId(''); setResponseId(''); }}><Plus size={17}/> New creation</button><div className="side-label">WORKSPACE</div><div className="side-item active"><ImageIcon size={16}/> Creative agent</div><div className="side-foot"><div className="avatar">M</div><div><b>My workspace</b><small>Personal studio</small></div></div></aside>
    <section className="main"><header className="topbar"><div><span className="online-dot"/> Agent ready</div><div className="top-right">Powered by <b>fal</b><span className="divider-v"/> <span className="model-pill">Agent SDK</span></div></header>
      <section className="conversation">{messages.length === 1 && <div className="hero"><div className="hero-icon"><Sparkles size={22}/></div><p className="eyebrow">YOUR AI CREATIVE STUDIO</p><h1>Ideas into <em>visuals.</em></h1><p className="hero-sub">A creative agent that thinks with you, makes with you, and gets better with every iteration.</p><div className="suggestions"><button onClick={() => runAgent('Create a premium product photograph of a sculptural glass perfume bottle on a warm stone surface, editorial studio lighting.')}> <span>✳</span> Product photography</button><button onClick={() => runAgent('Create a cinematic, surreal landscape image with a tiny red cabin beneath a huge moon.')}> <span>◒</span> Cinematic concept</button><button onClick={() => runAgent('Create a minimalist poster for a future music festival called AFTERGLOW.')}> <span>▧</span> Poster design</button></div></div>}
      <div className="messages">{messages.map((m, i) => <article className={`message ${m.role}`} key={i}><div className="msg-avatar">{m.role === 'assistant' ? <Sparkles size={15}/> : 'M'}</div><div className="msg-content"><div className="msg-name">{m.role === 'assistant' ? 'Forma' : 'You'}{m.status && <span className="status"> · {m.status}</span>}</div><div className="msg-text">{m.text}</div>{m.artifacts?.map((a, j) => <div className="artifact" key={a.id || j}>{a.files?.filter(f => f.url).map((f, k) => f.mime_type?.startsWith('image/') ? <img key={k} src={f.url} alt="Generated result"/> : <a key={k} href={f.url} target="_blank" rel="noreferrer">Open generated file</a>)}{a.id && <small>Artifact {a.id.slice(0, 10)}</small>}</div>)}{m.pending?.map((p, j) => <PendingCard key={j} pending={p} disabled={busy} onSubmit={v => submitAnswers(p, v)} onApproval={d => approval(p, d)}/>)}</div></article>)}</div><div ref={bottom}/></section>
      {notice && <div className="notice" role="alert">{notice}<button onClick={() => setNotice('')}><X size={14}/></button></div>}
      <form className="composer" onSubmit={e => { e.preventDefault(); runAgent(prompt); }}><textarea value={prompt} onChange={e => setPrompt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runAgent(prompt); } }} placeholder="Describe what you want to create…" rows={2} disabled={busy}/><div className="composer-bottom"><span>Be specific about style, subject, mood, and format.</span><button className="send" disabled={!prompt.trim() || busy} aria-label="Send prompt">{busy ? <LoaderCircle className="spin" size={17}/> : <ArrowUp size={18}/>}</button></div></form><footer>AI-generated content may need review. Generation can incur fal charges.</footer>
    </section>
  </main>;
}

function PendingCard({ pending, disabled, onSubmit, onApproval }: { pending: Pending; disabled: boolean; onSubmit: (v: Record<string, { selected: string[]; text: string }>) => void; onApproval: (d: 'approve' | 'reject') => void }) {
  const [values, setValues] = useState<Record<string, { selected: string[]; text: string }>>({});
  const isApproval = pending.kind === 'approval' || Boolean((pending as any).target);
  const questions = pending.questions || [];
  const canSubmit = questions.length > 0 && questions.every((q, i) => { const id = q.question_id || q.id || String(i); const v = values[id]; return Boolean(v && (v.selected.length || v.text.trim())); });
  if (isApproval) return <div className="pending"><b>Approval required</b><p>The agent is requesting permission to proceed with an action.</p><div className="approval-actions"><button disabled={disabled} onClick={() => onApproval('reject')} className="secondary">Reject</button><button disabled={disabled} onClick={() => onApproval('approve')} className="primary"><Check size={15}/> Approve</button></div></div>;
  return <div className="pending"><b>A few details</b>{questions.map((q, i) => { const id = q.question_id || q.id || String(i); const v = values[id] || { selected: [], text: '' }; return <div className="question" key={id}><p>{q.text || q.prompt || 'Please choose an option'}</p><div className="options">{(q.options || []).map((o, k) => { const oid = o.option_id || o.id || String(k); const selected = v.selected.includes(oid); return <button type="button" className={selected ? 'option selected' : 'option'} key={oid} onClick={() => setValues(old => ({ ...old, [id]: { ...v, selected: q.multiple ? (selected ? v.selected.filter(x => x !== oid) : [...v.selected, oid]) : [oid] } }))}>{selected && <Check size={13}/>} {o.label || o.text || oid}</button>; })}</div>{q.allow_text && <input className="answer-text" value={v.text} onChange={e => setValues(old => ({ ...old, [id]: { ...v, text: e.target.value } }))} placeholder="Or add your own details…"/>}</div>; })}<button className="primary submit-answer" disabled={disabled || !canSubmit} onClick={() => onSubmit(values)}>Submit answers <ArrowUp size={15}/></button></div>;
}
