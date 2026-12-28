import { useEffect, useMemo, useRef, useState } from 'react'
import { createSupportRequest, listSupportRequests } from '../../api/supportRequests.js'
import {
  createSubmissionGuard,
  loadCustomerSupportRequests,
  submitCustomerSupportRequest,
  toSupportRequestView,
  validateSupportRequest,
} from './customerSupportUtils.js'
import { formatSupportDate, helpTopics, supportCategories, supportFaqs } from './supportData.js'
import './CustomerHelpSupport.css'

export default function CustomerHelpSupport() {
  const [topic, setTopic] = useState('all')
  const [openFaq, setOpenFaq] = useState(supportFaqs[0].id)
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadCount, setReloadCount] = useState(0)
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState(supportCategories[0])
  const [message, setMessage] = useState('')
  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)
  const submissionGuard = useRef(createSubmissionGuard())

  const visibleFaqs = useMemo(() => topic === 'all' ? supportFaqs : supportFaqs.filter((faq) => faq.topic === topic), [topic])

  useEffect(() => {
    let active = true
    loadCustomerSupportRequests(listSupportRequests)
      .then((records) => {
        if (active) setRequests(records.map(toSupportRequestView))
      })
      .catch((error) => {
        if (active) setLoadError(error instanceof Error ? error.message : 'Support request history could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [reloadCount])

  function retryHistory() {
    setLoadError('')
    setLoading(true)
    setReloadCount((count) => count + 1)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const details = { subject, category, message }
    const validationError = validateSupportRequest(details)
    if (validationError) {
      setFormError(validationError)
      return
    }

    setFormError('')
    await submissionGuard.current.run(async () => {
      setSubmitting(true)
      setConfirmation(null)
      try {
        const created = await submitCustomerSupportRequest(createSupportRequest, details)
        setConfirmation(created)
        setSubject('')
        setCategory(supportCategories[0])
        setMessage('')
        setLoadError('')
        try {
          const records = await loadCustomerSupportRequests(listSupportRequests)
          setRequests(records.map(toSupportRequestView))
        } catch (error) {
          setLoadError(error instanceof Error ? error.message : 'Your request was created, but history could not be refreshed.')
        }
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'Your support request could not be submitted. Please try again.')
      } finally {
        setSubmitting(false)
      }
    })
  }

  return (
    <section className="customer-help-page" aria-labelledby="customer-help-title">
      <div className="customer-help-breadcrumb"><span>Portal</span><span>/</span><span>Customer Center</span><span>/</span><strong>Help &amp; Support</strong><span className="customer-help-demo-badge"><i />Customer support</span></div>
      <header className="customer-help-header"><div><span className="customer-help-eyebrow">MECHVO customer care</span><h1 id="customer-help-title">Help &amp; Support</h1><p>Find quick guidance or submit a support request to the MECHVO team.</p></div><div className="customer-help-header-icon"><span className="material-symbols-outlined" aria-hidden="true">support_agent</span></div></header>

      <div className="customer-help-quick-links"><a href="/customer/equipment"><span className="material-symbols-outlined" aria-hidden="true">construction</span><span><strong>Browse Equipment</strong><small>Explore sample rental machines</small></span><span className="material-symbols-outlined help-link-arrow" aria-hidden="true">arrow_forward</span></a><a href="/customer/my-bookings"><span className="material-symbols-outlined" aria-hidden="true">book_online</span><span><strong>My Bookings</strong><small>Review sample booking records</small></span><span className="material-symbols-outlined help-link-arrow" aria-hidden="true">arrow_forward</span></a><a href="/customer/payments"><span className="material-symbols-outlined" aria-hidden="true">receipt_long</span><span><strong>Payments</strong><small>View records linked to your bookings</small></span><span className="material-symbols-outlined help-link-arrow" aria-hidden="true">arrow_forward</span></a></div>

      {confirmation && <div className="customer-help-confirmation" role="status"><span className="material-symbols-outlined" aria-hidden="true">check_circle</span><div><strong>Support request submitted</strong><p>Reference {confirmation.requestNumber}. Your request has been saved to your account.</p></div><button type="button" aria-label="Dismiss confirmation" onClick={() => setConfirmation(null)}><span className="material-symbols-outlined" aria-hidden="true">close</span></button></div>}

      <div className="customer-help-main-grid">
        <section className="customer-help-faq-panel" aria-labelledby="customer-help-faq-title">
          <div className="customer-help-section-heading"><div><span className="material-symbols-outlined" aria-hidden="true">menu_book</span><div><h2 id="customer-help-faq-title">Frequently Asked Questions</h2><p>Quick help for common rental questions.</p></div></div><span className="customer-help-faq-count">{supportFaqs.length} guides</span></div>
          <div className="customer-help-topic-tabs" role="tablist" aria-label="Filter help topics"><button type="button" role="tab" aria-selected={topic === 'all'} className={topic === 'all' ? 'is-active' : ''} onClick={() => setTopic('all')}>All Topics</button>{helpTopics.map((item) => <button type="button" role="tab" aria-selected={topic === item.id} className={topic === item.id ? 'is-active' : ''} onClick={() => setTopic(item.id)} key={item.id}>{item.label}</button>)}</div>
          <div className="customer-help-faq-list">{visibleFaqs.map((faq) => <article className={openFaq === faq.id ? 'customer-help-faq is-open' : 'customer-help-faq'} key={faq.id}><h3><button type="button" aria-expanded={openFaq === faq.id} onClick={() => setOpenFaq((current) => current === faq.id ? '' : faq.id)}>{faq.question}<span className="material-symbols-outlined" aria-hidden="true">{openFaq === faq.id ? 'remove' : 'add'}</span></button></h3>{openFaq === faq.id && <p>{faq.answer}</p>}</article>)}</div>
          <div className="customer-help-guidance"><span className="material-symbols-outlined" aria-hidden="true">lightbulb</span><div><strong>Equipment rental guidance</strong><p>Check machine specifications and sample availability before starting a booking request. Real inventory and rental terms must be confirmed with the rental provider.</p></div></div>
        </section>

        <aside className="customer-help-side-column">
          <section className="customer-help-request-panel" aria-labelledby="support-request-title">
            <div className="customer-help-section-heading"><div><span className="material-symbols-outlined" aria-hidden="true">edit_note</span><div><h2 id="support-request-title">Submit a Support Request</h2><p>Your request is saved to your account.</p></div></div></div>
            <form className="customer-help-request-form" onSubmit={handleSubmit}>
              <label>Subject *<input type="text" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Briefly describe what you need" required maxLength={100} /></label>
              <label>Category *<select value={category} onChange={(event) => setCategory(event.target.value)} required>{supportCategories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>Message *<textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Add the details that will help explain your question or equipment problem" rows={5} required maxLength={1000} /></label>
              {formError && <p className="customer-help-form-error" role="alert">{formError}</p>}
              <p className="customer-help-form-note"><span className="material-symbols-outlined" aria-hidden="true">info</span>Do not include passwords, payment card details, or other sensitive information.</p>
              <button type="submit" className="customer-help-submit" disabled={submitting}><span className="material-symbols-outlined" aria-hidden="true">{submitting ? 'hourglass_top' : 'send'}</span>{submitting ? 'Submitting…' : 'Submit Support Request'}</button>
            </form>
          </section>

          <section className="customer-help-contact-panel"><span className="material-symbols-outlined customer-help-contact-icon" aria-hidden="true">headset_mic</span><div><span className="customer-help-eyebrow">Contact information</span><h2>Need direct assistance?</h2><p>Demonstration contact number:</p><strong>(800) 555-MECH</strong><small>This is sample information for the interface. This page does not connect to a monitored support desk.</small></div></section>
        </aside>
      </div>

      <section className="customer-help-history" aria-labelledby="support-history-title"><div className="customer-help-section-heading"><div><span className="material-symbols-outlined" aria-hidden="true">history</span><div><h2 id="support-history-title">Support Request History</h2><p>Your support requests saved to your MECHVO account.</p></div></div><span className="customer-help-faq-count">{requests.length} requests</span></div>
        {loading && <p className="customer-help-history-state" role="status">Loading your support requests…</p>}
        {!loading && loadError && <div className="customer-help-history-state customer-help-history-error" role="alert"><p>{loadError}</p><button type="button" onClick={retryHistory}>Retry</button></div>}
        {!loading && !loadError && requests.length > 0 && <div className="customer-help-history-list">{requests.map((request) => <article className="customer-help-history-item" key={request.id}><div className="customer-help-history-icon"><span className="material-symbols-outlined" aria-hidden="true">{request.category === 'Equipment problem' ? 'build' : 'support_agent'}</span></div><div className="customer-help-history-main"><div><span>{request.requestNumber}</span><strong>{request.category}</strong></div><h3>{request.subject}</h3><p>{request.message}</p>{request.adminResponse && <div className="customer-help-admin-response"><strong>Admin response</strong><p>{request.adminResponse}</p></div>}<time dateTime={request.createdAt}>{formatSupportDate(request.createdAt)}</time></div><span className="customer-help-history-status">{request.status}</span></article>)}</div>}
        {!loading && !loadError && requests.length === 0 && <div className="customer-help-empty">You have not submitted any support requests yet.</div>}
      </section>

      <p className="customer-help-disclaimer"><span className="material-symbols-outlined" aria-hidden="true">info</span>FAQs and contact details are examples. The contact number is not monitored. Support requests submitted here are saved to your MECHVO account.</p>
    </section>
  )
}
