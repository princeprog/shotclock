import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mailHref, phoneHref, supportContact } from '../lib/support-contact.ts'

test('a dedicated support mailbox takes over from the access mailbox only when valid', () => {
  assert.deepEqual(supportContact({}), { email: '', phone: '', hours: '' })
  assert.equal(supportContact({ ACCESS_REQUEST_EMAIL: 'access@example.test' }).email, 'access@example.test')
  assert.equal(supportContact({ SUPPORT_EMAIL: ' help@example.test ', ACCESS_REQUEST_EMAIL: 'access@example.test' }).email, 'help@example.test')
  assert.equal(supportContact({ SUPPORT_EMAIL: 'help@example.test?cc=x@example.test', ACCESS_REQUEST_EMAIL: 'access@example.test' }).email, 'access@example.test')
  assert.equal(supportContact({ SUPPORT_EMAIL: 'not an address' }).email, '')
})

test('phone numbers and hours are shown only when they are plain values', () => {
  assert.equal(supportContact({ SUPPORT_PHONE: '+63 917 123 4567' }).phone, '+63 917 123 4567')
  assert.equal(supportContact({ SUPPORT_PHONE: '(02) 8123-4567' }).phone, '(02) 8123-4567')
  assert.equal(supportContact({ SUPPORT_PHONE: '0917-123-4567' }).phone, '0917-123-4567')
  assert.equal(supportContact({ SUPPORT_PHONE: '123-45' }).phone, '')
  assert.equal(supportContact({ SUPPORT_PHONE: '+1 234 567 890 123 456 789' }).phone, '')
  assert.equal(supportContact({ SUPPORT_PHONE: 'javascript:alert(1)' }).phone, '')
  assert.equal(supportContact({ SUPPORT_HOURS: 'Mon–Sat, 8:00–20:00 (game days until the last buzzer)' }).hours, 'Mon–Sat, 8:00–20:00 (game days until the last buzzer)')
  assert.equal(supportContact({ SUPPORT_HOURS: '<b>Always</b>' }).hours, '')
  assert.equal(supportContact({ SUPPORT_HOURS: 'x'.repeat(81) }).hours, '')
  assert.equal(supportContact({ SUPPORT_HOURS: 'Daily\u0007' }).hours, '')
})

test('contact links carry only the number and an encoded subject', () => {
  assert.equal(phoneHref('+63 (917) 123-4567'), 'tel:+639171234567')
  assert.equal(mailHref('help@example.test', 'Shotclock help: Scorekeeper guide'), 'mailto:help@example.test?subject=Shotclock%20help%3A%20Scorekeeper%20guide')
})
