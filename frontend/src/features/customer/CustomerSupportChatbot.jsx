import { useEffect, useRef, useState } from 'react'
import { listBookings } from '../../api/bookings.js'
import { listEquipment } from '../../api/equipment.js'
import {
  buildBotResponse,
  getChatbotApiErrorResponse,
  getChatbotLoadingMessage,
} from './customerChatbotAnswers.js'
import './CustomerSupportChatbot.css'

let customerChatSequence = 0
function createCustomerChatId(role) { return `${role}-${Date.now()}-${++customerChatSequence}` }

const welcomeMessage = {
  id: 'welcome',
  role: 'bot',
  text: 'Hello! Welcome to MECHVO Support. I can check live equipment and your bookings, explain how to book or cancel, and answer general rental questions. What would you like to know?',
  actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
}

const frequentlyAskedQuestions = [
  'What equipment is currently available?',
  'How are rental prices calculated?',
  'How can I book an excavator?',
  'How do I cancel my booking?',
  'What is my booking status?',
  'When should I return equipment?',
  'How can I contact support?',
]

export default function CustomerSupportChatbot() {
  const [messages, setMessages] = useState([welcomeMessage])
  const [draft, setDraft] = useState('')
  const [loadingMessage, setLoadingMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const messageEndRef = useRef(null)

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages])

  async function sendMessage(text = draft) {
    const question = text.trim()
    if (!question || isLoading) return
    setMessages((current) => [
      ...current,
      { id: createCustomerChatId('customer'), role: 'customer', text: question, actions: [] },
    ])
    setDraft('')
    setIsLoading(true)
    setLoadingMessage(getChatbotLoadingMessage(question))
    try {
      const response = await buildBotResponse(question, { listEquipment, listBookings })
      setMessages((current) => [
        ...current,
        { id: createCustomerChatId('assistant'), role: 'bot', ...response },
      ])
    } catch (error) {
      const response = getChatbotApiErrorResponse(question, error)
      setMessages((current) => [
        ...current,
        { id: createCustomerChatId('assistant'), role: 'bot', ...response },
      ])
    } finally {
      setLoadingMessage('')
      setIsLoading(false)
    }
  }

  function handleSubmit(event) {
    event.preventDefault()
    sendMessage()
  }

  function clearConversation() {
    if (isLoading) return
    setMessages([welcomeMessage])
    setDraft('')
  }

  return (
    <section className="customer-support-chat-page" aria-labelledby="support-chat-title">
      <header className="support-chat-page-heading"><div><p className="support-chat-eyebrow">Customer help center</p><h1 id="support-chat-title">MECHVO Support Chat</h1><p>Get live equipment and booking information, plus clear rental guidance.</p></div><span className="support-chat-demo-badge"><i />Customer assistant</span></header>

      <div className="support-chat-layout">
        <aside className="support-chat-sidebar">
          <div className="support-chat-agent-card"><div className="support-chat-agent-icon"><span className="material-symbols-outlined" aria-hidden="true">smart_toy</span></div><div><strong>MECHVO Fleet Assistant</strong><span><i />Live inventory and booking lookup</span></div></div>
          <div className="support-chat-info"><span className="material-symbols-outlined" aria-hidden="true">info</span><p>This assistant uses simple keyword rules. Equipment and your bookings are loaded from MECHVO’s authenticated APIs.</p></div>
          <div className="support-chat-faqs"><div className="support-chat-faq-heading"><h2>Frequently Asked Questions</h2><span>Tap to ask</span></div><div>{frequentlyAskedQuestions.map((question) => <button type="button" key={question} onClick={() => sendMessage(question)} disabled={isLoading}>{question}<span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></button>)}</div></div>
          <a className="support-chat-browse-link" href="/customer/equipment"><span className="material-symbols-outlined" aria-hidden="true">construction</span>Browse equipment</a>
        </aside>

        <section className="support-chat-window" aria-label="Chat conversation">
          <div className="support-chat-window-header"><div><div className="support-chat-small-avatar"><span className="material-symbols-outlined" aria-hidden="true">smart_toy</span></div><div><strong>MECHVO Fleet Assistant</strong><span>Rule-based guidance</span></div></div><button type="button" onClick={clearConversation} disabled={isLoading}><span className="material-symbols-outlined" aria-hidden="true">delete_sweep</span>Clear conversation</button></div>
          <div className="support-chat-messages" aria-live="polite" aria-relevant="additions text">
            <div className="support-chat-day-label">Current session</div>
            {messages.map((message) => (
              <article key={message.id} className={`support-chat-message ${message.role === 'customer' ? 'from-customer' : 'from-bot'}`}>
                {message.role === 'bot' && <div className="support-chat-message-avatar"><span className="material-symbols-outlined" aria-hidden="true">smart_toy</span></div>}
                <div className="support-chat-bubble"><p>{message.text}</p>{message.actions?.length > 0 && <div className="support-chat-response-actions">{message.actions.map((action) => <a href={action.href} key={`${message.id}-${action.href}`}>{action.label}<span aria-hidden="true"> &rarr;</span></a>)}</div>}</div>
                {message.role === 'customer' && <div className="support-chat-customer-avatar" aria-label="You">You</div>}
              </article>
            ))}
            {loadingMessage && <article className="support-chat-message from-bot" role="status"><div className="support-chat-message-avatar"><span className="material-symbols-outlined" aria-hidden="true">smart_toy</span></div><div className="support-chat-bubble"><p>{loadingMessage}</p></div></article>}
            <div ref={messageEndRef} />
          </div>
          <div className="support-chat-quick-faqs"><span>Quick questions</span><div>{frequentlyAskedQuestions.slice(0, 4).map((question) => <button type="button" key={question} onClick={() => sendMessage(question)} disabled={isLoading}>{question}</button>)}</div></div>
          <form className="support-chat-composer" onSubmit={handleSubmit}><label className="sr-only" htmlFor="support-chat-input">Your message</label><input id="support-chat-input" type="text" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask MECHVO about equipment or rentals..." autoComplete="off" disabled={isLoading} /><button type="submit" aria-label="Send message" disabled={!draft.trim() || isLoading}><span className="material-symbols-outlined" aria-hidden="true">{isLoading ? 'hourglass_top' : 'send'}</span></button></form>
          <p className="support-chat-session-note">Chat history stays in this page session and is cleared when you clear the conversation or leave this page. No password or token is stored by the chatbot.</p>
        </section>
      </div>
    </section>
  )
}
