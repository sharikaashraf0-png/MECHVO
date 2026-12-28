export function toCustomerProfileForm(profile) {
  return {
    full_name: profile.full_name || '',
    email: profile.email || '',
    phone: profile.phone || '',
    company_name: profile.company_name || '',
    delivery_address: profile.delivery_address || '',
  }
}

export function customerProfileUpdate(form) {
  return {
    full_name: form.full_name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    company_name: form.company_name.trim() || null,
    delivery_address: form.delivery_address.trim(),
  }
}
