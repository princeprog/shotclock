// Public support details for organizers and officials, read from server settings at request time.
export type SupportContact = { email: string; phone: string; hours: string }

const EMAIL = /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/
// International or local formats such as +63 917 123 4567 or (02) 8123-4567, with 7 to 15 digits.
const PHONE = /^(?=(?:\D*\d){7,15}\D*$)\+?[\d(][\d ()-]{5,22}$/

export function supportContact(env: Record<string, string | undefined>): SupportContact {
  // SUPPORT_EMAIL takes over from the shared access mailbox when the operator sets a dedicated address.
  const email = [env.SUPPORT_EMAIL, env.ACCESS_REQUEST_EMAIL].map((value) => value?.trim() ?? '').find((value) => EMAIL.test(value)) ?? ''
  const phone = env.SUPPORT_PHONE?.trim() ?? ''
  const hours = env.SUPPORT_HOURS?.trim() ?? ''
  return {
    email,
    phone: PHONE.test(phone) ? phone : '',
    hours: hours.length <= 80 && !/[<>]/.test(hours) && Array.from(hours).every((char) => char >= ' ') ? hours : '',
  }
}

export function phoneHref(phone: string) {
  return 'tel:' + phone.replace(/[^\d+]/g, '')
}

export function mailHref(email: string, subject: string) {
  return 'mailto:' + email + '?subject=' + encodeURIComponent(subject)
}
