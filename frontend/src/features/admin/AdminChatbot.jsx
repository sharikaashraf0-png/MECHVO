import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { askAI, clearAI, downloadAIChat, downloadAIReport, getAIState, setAISettings, subscribeAI } from '../../api/adminAi.js'
import AdminModelEvaluationCharts from './AdminModelEvaluationCharts.jsx'
import './AdminChatbot.css'

const topics = [
  ['model_evaluation', 'ML Model Evaluation'], ['forecast_evaluation', 'Business Forecasting Evaluation'], ['summary', 'Business overview'], ['priority', 'Today’s priorities'], ['bookings', 'Booking status'], ['payments', 'Outstanding balances'],
  ['fleet', 'Fleet status'], ['maintenance', 'Maintenance review'], ['prediction', 'Failure model'], ['forecast', 'Business forecasting'],
  ['performance', 'Most booked equipment'], ['customers', 'Customer activity'], ['support', 'Support requests'], ['mobilization', 'Dispatch & return'],
  ['usage', 'Usage and downtime'], ['anomalies', 'Record consistency'], ['margin', 'Income less maintenance'], ['season', 'Monthly trends'],
  ['pricing', 'Rate what-if'], ['allocation', 'Allocation shortlist'], ['expansion', 'Fleet expansion review'], ['replacement', 'Replacement review'],
  ['search', 'Equipment / booking search'], ['notifications', 'Unread notifications'],
]
const pageTopics = { dashboard: 'summary', bookings: 'bookings', equipment: 'fleet', 'rental-listings': 'fleet', maintenance: 'maintenance', payments: 'payments', reports: 'summary', customers: 'customers', support: 'support', mobilization: 'mobilization', operations: 'usage', notifications: 'notifications' }
const periods = [['last_7_days','Last 7 days'],['last_30_days','Last 30 days'],['this_quarter','This quarter'],['year_to_date','Year to date']]
const defaults = { language: 'en', period: 'last_30_days', equipment_id: '', search: '', start_date: '', end_date: '', rate_change: 10, market_index: 1, available_ratio: .85, average_rental_days: 4, collection_ratio: .8, operating_cost_ratio: .65 }
const format = (value, unit) => {
  if (value == null) return 'Not recorded'
  if (unit === 'INR') return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value))
  if (unit === '%') return value + '%'
  return typeof value === 'number' ? new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value) : String(value)
}
function Result({ result }) {
  const max = Math.max(1, ...result.chart.map((point) => Number(point.value) || 0))
  return <div className="mai-result">
    <div className="mai-result-title"><strong>{result.title}</strong><span className={result.source.includes('Experimental') ? 'mai-source experimental' : 'mai-source'}>{result.source}</span></div>
    <p>{result.reply}</p>
    {result.cards.length > 0 && <div className="mai-cards">{result.cards.map((card, i) => <div key={i}><small>{card.label}</small><b>{format(card.value, card.unit)}</b></div>)}</div>}
    {!['model_evaluation', 'forecast_evaluation'].includes(result.topic) && result.chart.length > 0 && <div className="mai-chart"><strong>{result.chart_label || 'Recorded counts'}</strong>{result.chart.map((point, i) => <div key={i}><span>{point.label}</span><div className="mai-bar-track"><i style={{ width: Math.min(100, Math.max(0, Number(point.value) / max * 100)) + '%' }} /></div><b>{format(point.value)}</b></div>)}</div>}
    {['model_evaluation', 'forecast_evaluation'].includes(result.topic) && <AdminModelEvaluationCharts result={result} />}
    {result.tables.map((table, i) => <div className="mai-table-box" key={i}><table><thead><tr>{table.columns.map((column, j) => <th key={j}>{column.replaceAll('_',' ')}</th>)}</tr></thead><tbody>{table.rows.map((row, j) => <tr key={j}>{row.map((cell, k) => <td key={k}>{format(cell, /INR|amount|outstanding|rate|income|maintenance|difference|paid/i.test(table.columns[k]) && typeof cell === 'number' && (!/records|count|hours|date|status/i.test(table.columns[k])) ? 'INR' : '')}</td>)}</tr>)}</tbody></table>{!table.rows.length && <p>No matching records.</p>}<small>{table.rows.length} rows shown</small></div>)}
    {result.notes.length > 0 && <details><summary>Sources, interpretation & limitations</summary><ul>{result.notes.map((note,i) => <li key={i}>{note}</li>)}</ul><small>Retrieved: {new Date(result.as_of).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</small></details>}
    <div className="mai-actions">{result.links.map((link) => <a href={link.href} key={link.href}>{link.label} <span aria-hidden="true">↗</span></a>)}<button type="button" onClick={() => downloadAIReport(result)}>CSV</button><button type="button" onClick={() => { if ('speechSynthesis' in window) { const utterance = new SpeechSynthesisUtterance(result.reply); utterance.lang = /[\u0D00-\u0D7F]/.test(result.reply) ? 'ml-IN' : 'en-IN'; window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance) } }} disabled={!('speechSynthesis' in window)}>Read aloud</button></div>
  </div>
}
function ChatPanel({ page, compact = false }) {
  const { messages, busy, error, settings: saved } = useSyncExternalStore(subscribeAI, getAIState, getAIState)
  const settings = { ...defaults, ...saved }
  const [draft, setDraft] = useState('')
  const [topic, setTopic] = useState('')
  const [voiceError, setVoiceError] = useState('')
  const transcript = useRef(null)
  const recognizer = useRef(null)
  const lastTopic = [...messages].reverse().find((m) => m.result)?.result.topic
  const currentPageTopic = pageTopics[page.split('/').at(-1)] || 'summary'
  const set = (name, value) => setAISettings({ [name]: value })
  useEffect(() => { transcript.current?.scrollTo({ top: transcript.current.scrollHeight, behavior: 'smooth' }) }, [messages, busy])
  useEffect(() => () => { recognizer.current?.abort(); if ('speechSynthesis' in window) window.speechSynthesis.cancel() }, [])
  function send(message = draft, explicit = topic) {
    if (busy || (!message.trim() && !explicit)) return
    const payload = { ...settings, page, topic: explicit || null,
      equipment_id: settings.equipment_id ? Number(settings.equipment_id) : null,
      start_date: settings.start_date || null, end_date: settings.end_date || null }
    setDraft('')
    setTopic('')
    void askAI(message.trim() || topics.find(([id]) => id === explicit)?.[1] || 'Review current page', payload)
  }
  function voice() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) { setVoiceError('Voice input is not supported by this browser. Type your question instead.'); return }
    try {
      recognizer.current?.abort()
      const recognition = new Recognition()
      recognizer.current = recognition
      recognition.lang = settings.language === 'ml' ? 'ml-IN' : 'en-IN'
      recognition.onresult = (event) => setDraft(event.results[0][0].transcript.slice(0, 500))
      recognition.onerror = () => setVoiceError('Voice input unavailable. Check microphone permissions or type your question.')
      setVoiceError('')
      recognition.start()
    } catch { setVoiceError('Microphone could not start.') }
  }
  const needs = topic || lastTopic
  const question = settings.language === 'ml' ? 'ചോദ്യം ചോദിക്കുക…' : 'Ask about bookings, equipment, payments…'
  return <section className={'mai-panel' + (compact ? ' mai-compact' : '')} aria-label="MECHVO AI chat">
    <div className="mai-toolbar"><div><span className="mai-status-dot" /> <b>MECHVO AI</b><small> Read-only admin intelligence</small></div><div className="mai-actions"><button type="button" disabled={!messages.length} onClick={() => downloadAIChat(messages)}>Export chat</button><button type="button" onClick={() => { if (window.confirm('Clear the current chat?')) clearAI() }}>New chat</button></div></div>
    <div className="mai-controls">
      <label>Topic<select value={topic} onChange={(event) => setTopic(event.target.value)}><option value="">Ask a question</option>{topics.map(([id,label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label>Period<select value={settings.period} onChange={(event) => set('period',event.target.value)}>{periods.map(([id,label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label>Language<select value={settings.language} onChange={(event) => set('language',event.target.value)}><option value="en">English</option><option value="ml">Malayalam</option></select></label>
      <button type="button" disabled={busy} onClick={() => send('Review this page',currentPageTopic)}>Review this page</button>
    </div>
    <div className="mai-transcript" ref={transcript} role="log" aria-live="polite">
      {!messages.length && <div className="mai-welcome"><div className="mai-logo">✦</div><h2>How can I help with your fleet?</h2><p>Ask about recorded operations, financial balances, maintenance or run an experimental ML scenario.</p><div className="mai-prompts">{topics.slice(0,compact ? 6 : 10).map(([id,label]) => <button type="button" key={id} disabled={busy} onClick={() => ['prediction','forecast'].includes(id) ? setTopic(id) : send(label,id)}>{label} <span aria-hidden="true">↗</span></button>)}</div></div>}
      {messages.map((m) => <article key={m.id} className={'mai-message '+m.role}>{m.role==='user' ? <p>{m.text}</p> : <Result result={m.result}/>}</article>)}
      {busy && <p className="mai-loading" role="status">Checking MECHVO records…</p>}
    </div>
    <div className="mai-bottom">
      <details open={['prediction','forecast','pricing','allocation','search'].includes(topic) || undefined}><summary>Equipment and scenario inputs</summary><div className="mai-assumptions">
        <label>Equipment ID<input type="number" min="1" step="1" value={settings.equipment_id} onChange={(e) => set('equipment_id',e.target.value)} placeholder="Optional" /></label>
        <label>Search term<input maxLength="120" value={settings.search} onChange={(e) => set('search',e.target.value)} placeholder="Name / category" /></label>
        <label>Rental start<input type="date" value={settings.start_date} onChange={(e) => set('start_date',e.target.value)} /></label>
        <label>Rental end<input type="date" value={settings.end_date} onChange={(e) => set('end_date',e.target.value)} /></label>
        <label>Rate change ({settings.rate_change}%)<input type="range" min="-50" max="50" value={settings.rate_change} onChange={(e) => set('rate_change',Number(e.target.value))}/></label>
        {needs==='forecast' && [['market_index','Market demand index',.75,1.25,.01],['available_ratio','Fleet availability',.72,.98,.01],['average_rental_days','Average rental days',2,6,.1],['collection_ratio','Collection ratio',.65,.95,.01],['operating_cost_ratio','Operating cost ratio',.45,.85,.01]].map(([key,label,min,max,step]) => <label key={key}>{label} ({settings[key]})<input type="range" min={min} max={max} step={step} value={settings[key]} onChange={(e) => set(key,Number(e.target.value))}/></label>)}
      </div></details>
      {(error || voiceError) && <p className="mai-error" role="alert">{error || voiceError}</p>}
      <form className="mai-compose" onSubmit={(e) => { e.preventDefault(); send() }}><input aria-label="Question for MECHVO AI" maxLength="500" value={draft} placeholder={question} onChange={(e) => setDraft(e.target.value)}/><button type="button" onClick={voice} aria-label="Voice input" title="Voice input" disabled={busy}>🎙</button><button className="mai-primary" type="submit" disabled={busy || (!draft.trim() && !topic)}>Send</button></form>
      <small>Recorded data · Rule-based language routing · Experimental ML when selected</small>
    </div>
  </section>
}
export default function AdminChatbot() {
  return <main className="mai-page"><header className="mai-heading"><div><p>FLEET INTELLIGENCE</p><h1>MECHVO AI</h1><span>Business insights, operations and predictive models in one place.</span></div></header><ChatPanel page="/admin/chatbot" /></main>
}
export function AdminFloatingAI({ page }) {
  const [open,setOpen] = useState(false)
  const button = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if(e.key==='Escape') { setOpen(false); button.current?.focus() } }
    window.addEventListener('keydown',close)
    return () => window.removeEventListener('keydown',close)
  },[open])
  if (page === '/admin/chatbot') return null
  return <div className="mai-floating">
    {open && <aside className="mai-popup" aria-label="MECHVO AI assistant"><div className="mai-popup-head"><strong>MECHVO AI</strong><div><a href="/admin/chatbot">Full screen ↗</a><button type="button" aria-label="Close assistant" onClick={() => { setOpen(false); button.current?.focus() }}>×</button></div></div><ChatPanel page={page} compact /></aside>}
    <button ref={button} className="mai-fab" type="button" aria-expanded={open} onClick={() => setOpen(!open)}><span aria-hidden="true">✦</span> {open ? 'Close AI' : 'MECHVO AI'}</button>
  </div>
}
