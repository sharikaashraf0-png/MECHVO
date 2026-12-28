export const supportCategories = [
  'Equipment rental',
  'Booking or cancellation',
  'Payment or invoice',
  'Equipment problem',
  'Other question',
]

export const helpTopics = [
  { id: 'equipment', label: 'Equipment' },
  { id: 'booking', label: 'Booking & cancellation' },
  { id: 'payment', label: 'Payments' },
  { id: 'problem', label: 'Equipment problems' },
]

export const supportFaqs = [
  { id: 'equipment-availability', topic: 'equipment', question: 'How can I check which equipment is available?', answer: 'Browse Available Equipment to see current listing availability. Stock for your selected rental dates is checked again before a Booking is created. Request-only listings can still be sent to Admin for review.' },
  { id: 'equipment-guidance', topic: 'equipment', question: 'How do I choose the right equipment?', answer: 'Review each machine’s category, description, daily rental rate, and specifications on its details page. If you are unsure which machine fits a job, choose Equipment rental in the support form and describe the work.' },
  { id: 'booking-steps', topic: 'booking', question: 'How do I request equipment?', answer: 'Choose equipment, rental dates, and a delivery address, then submit the request from your signed-in account. Admin reviews the request and quotation; only your Book Now confirmation creates a Booking, with availability checked again.' },
  { id: 'booking-cancel', topic: 'booking', question: 'How do I change or cancel a booking?', answer: 'Open My Bookings to review your saved requests and bookings. Pending bookings can be cancelled; cancelling an approved booking requires Admin review. For a rental request that has not become a Booking, contact Admin through Support.' },
  { id: 'payment-help', topic: 'payment', question: 'How can I pay an invoice?', answer: 'The Payments page displays payment records linked to your bookings. MECHVO does not collect payment information or process transactions. Contact the Admin about a record or use the payment method arranged with your rental provider; do not enter card or bank details in MECHVO.' },
  { id: 'equipment-problem', topic: 'problem', question: 'What should I do if rented equipment has a problem?', answer: 'For a real equipment fault, stop using the machine if it may be unsafe and contact the rental provider using the support details on your actual rental paperwork. This sample portal cannot dispatch a mechanic or create a live service case.' },
]

export function formatSupportDate(value) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}
