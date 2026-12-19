import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import * as roles from '../lib/official-roles.ts'
import * as navigation from '../lib/organization-navigation.ts'
import * as selection from '../lib/organization-selection.ts'

const require = createRequire(import.meta.url)
const fileName = 'components/organization-picker.tsx'
const source = readFileSync(new URL('../' + fileName, import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
})
const owner = { id: 'a', name: 'Club A', role: 'owner', suspended_at: null }
const admin = { id: 'b', name: 'Club B', role: 'admin', suspended_at: null }
const id = '11111111-1111-4111-8111-111111111111'

// Exercise the real picker and its navigation effect with isolated access responses.
function render({ organizations = [owner], assignments = [], returnTo, hash = '', manage = false, invitation = false, fresh = true, access, error } = {}) {
  const effects = []
  const redirects = []
  const selected = []
  const saved = []
  const responses = { organizations, 'scorekeeping/games': { leagues: assignments, suspendedCount: 0 }, 'return-access': access }
  const mocks = {
    react: { ...require('react'), useEffect: effect => effects.push(effect) },
    'next/link': { default: 'a' }, 'next/navigation': { useRouter: () => ({ replace: url => { redirects.push(url) } }) },
    '@tanstack/react-query': {
      useQueryClient: () => ({}), useMutation: () => ({}),
      useQuery: ({ queryKey: [, key] }) => ({
        data: responses[key], isSuccess: !error, isError: !!error && key === 'organizations',
        error, isFetchedAfterMount: fresh, isFetching: !fresh,
      }),
    },
    '@/components/app-providers': { AccessLink: () => null },
    '@/components/ui/alert': { Alert: 'div', AlertTitle: 'h2', AlertDescription: 'div' },
    '@/components/ui/button': { Button: ({ children, 'aria-label': label }) => createElement('button', { 'aria-label': label }, children) },
    '@/components/ui/card': { Card: 'div', CardContent: 'div' },
    '@/components/ui/field': {}, '@/components/ui/input': {}, '@/components/ui/skeleton': { Skeleton: 'div' },
    '@/lib/league-client': {}, '@/lib/organization-navigation': navigation, '@/lib/official-roles': roles,
    '@/lib/organization-selection': { ...selection, saveOrganizationSelection: value => saved.push(value) },
    '@/lib/pending-invitation': { readPendingInvitation: () => invitation },
    '@/lib/session-freshness': { markWorkspaceFresh() {} },
    '@/lib/store-hooks': { useAppDispatch: () => value => selected.push(value) },
    '@/lib/ui-slice': { selectOrganization: value => value },
  }
  const exports = {}
  vm.runInNewContext(outputText, { exports, require: name => mocks[name] ?? require(name), window: { location: { hash } } })
  const html = renderToStaticMarkup(createElement(exports.OrganizationPicker, { returnTo, manage }))
  effects.forEach(effect => effect())
  assert.deepEqual(saved, selected)
  return { html, redirects, selected }
}

test('shows the actual role and permits only owners to rename an active organization', () => {
  const { html, redirects } = render({ organizations: [owner, admin, { ...owner, id: 'c', name: 'Other', suspended_at: 'today' }] })
  assert.match(html, /Owner/)
  assert.match(html, /Admin/)
  assert.match(html, /Rename Club A/)
  assert.doesNotMatch(html, /Rename Club B|Other/)
  assert.deepEqual(redirects, [])
  assert.doesNotMatch(render({ manage: true, organizations: [admin] }).html, /Rename/)
})

test('entry waits for fresh access, keeps filters and gives invitations priority', () => {
  const returnTo = '/setup?step=venues'
  assert.deepEqual(render({ returnTo, fresh: false }).redirects, [])
  const failed = render({ returnTo, error: new Error('Try again in 8 seconds.') })
  assert.deepEqual(failed.redirects, [])
  assert.match(failed.html, /8 seconds/)
  assert.deepEqual(render({ returnTo, invitation: true }).redirects, ['/invitations/accept'])
  const active = render({ returnTo, hash: '#court' })
  assert.deepEqual(active.redirects, ['/setup?step=venues#court'])
  assert.deepEqual(active.selected, ['a'])
  assert.deepEqual(render({ returnTo: '/manage/staff', organizations: [admin] }).redirects, ['/'])
  assert.deepEqual(render({ returnTo: '/manage/officials', organizations: [], assignments: [{ role: 'statistician' }] }).redirects, ['/scorekeeping'])
})

test('a deep link needs the matching organization or the specific game permission', () => {
  const roster = `/manage/rosters/${id}?page=2`
  assert.deepEqual(render({ returnTo: roster, access: { organizationId: 'a' } }).redirects, [roster])
  assert.deepEqual(render({ returnTo: roster, access: { organizationId: 'b' } }).redirects, ['/'])
  const game = `/scorekeeping/games/${id}`
  const options = { organizations: [], assignments: [{ role: 'timekeeper' }], access: { permissions: { score: false, clock: true } } }
  assert.deepEqual(render({ ...options, returnTo: game }).redirects, ['/scorekeeping?access=changed'])
  assert.deepEqual(render({ ...options, returnTo: game + '/clock', hash: '#timer' }).redirects, [game + '/clock#timer'])
  assert.deepEqual(render({ ...options, organizations: [owner], returnTo: game + '/clock' }).selected, [])
})
