export const CUSTOMER_HOME_PATH = '/customer/dashboard'

export const customerRoutes = [
  { path: CUSTOMER_HOME_PATH, label: 'Home', group: 'Home', icon: 'house', title: 'Customer dashboard', reference: 'mechvo_customer_dashboard_2', description: 'Customer overview and quick access to rentals.' },
  { path: '/customer/equipment', label: 'Equipment', group: 'Rentals', icon: 'construction', title: 'Available equipment', reference: 'mechvo_available_equipment', description: 'Browse equipment available to rent.' },
  { path: '/customer/book-equipment', label: 'Booking Request', group: 'Rentals', icon: 'clipboard-plus', title: 'Equipment booking request', reference: 'mechvo_book_equipment', description: 'Submit an equipment rental request for Admin review.' },
  { path: '/customer/my-bookings', label: 'My Bookings', group: 'Rentals', icon: 'calendar-days', title: 'My bookings', reference: 'mechvo_my_bookings', description: 'View current and past equipment bookings.' },
  { path: '/customer/mobilizations', label: 'Mobilization', group: 'Rentals', icon: 'truck', title: 'Equipment mobilization', reference: 'customer equipment mobilization tracking', description: 'Track dispatch, delivery, and return milestones for your rentals.' },
  { path: '/customer/payments', label: 'Payments', group: 'Finance', icon: 'credit-card', title: 'Customer payments', reference: 'mechvo_payments_invoices', description: 'View payment records linked to your bookings.' },
  { path: '/customer/ai-pricing', label: 'Price Estimator', group: 'Finance', icon: 'calculator', title: 'Customer rental price estimator', reference: 'mechvo_ai_rental_price_prediction', description: 'Calculate a sample rental and delivery estimate.' },
  { path: '/customer/documents', label: 'My Documents', group: 'My Account', icon: 'files', title: 'Rental documents', reference: 'customer and booking document management', description: 'Upload supporting files and view documents linked to your bookings.' },
  { path: '/customer/notifications', label: 'Notifications', group: 'My Account', icon: 'bell', title: 'Notifications', reference: 'mechvo_notifications_1', description: 'Booking approval, rejection, and completion updates.' },
  { path: '/customer/profile', label: 'My Profile', group: 'My Account', icon: 'user-round', title: 'Customer profile', reference: 'mechvo_customer_profile', description: 'Customer contact and account details.' },
  { path: '/customer/ai-assistant', label: 'Support Chat', group: 'Help', icon: 'message-circle', title: 'Customer support chat', reference: 'mechvo_customer_ai_chatbot_mobile', description: 'Rule-based answers for rental questions.' },
  { path: '/customer/help-support', label: 'Help & Support', group: 'Help', icon: 'circle-help', title: 'Help and support', reference: 'related Customer chatbot and booking confirmation mobile designs', description: 'Rental guidance, FAQs, and support requests.' },
]
