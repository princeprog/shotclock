import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../app/api/league/[...path]/route.ts', import.meta.url), 'utf8')
const policy = source.slice(source.indexOf('const uuid'), source.indexOf('async function readBoundedBody'))
const routes = runInNewContext(policy.replace(': Record<string, RegExp[]>', '') + '\nroutes')
const allowed = (method, path) => routes[method].some(rule => rule.test(path))
const id = '11111111-1111-4111-8111-111111111111'
const root = `organizations/${id}`

test('staff, activity and publication permission routes expose only the supported verbs', () => {
  for (const [path, verbs] of [
    [root + '/staff', ['GET']], [root + '/activity', ['GET']],
    [root + '/staff/invitations', ['POST']], [root + '/staff/' + id, ['DELETE']],
    [root + '/staff/invitations/' + id, ['DELETE']], [root + '/staff/invitations/' + id + '/resend', ['POST']],
    ['seasons/' + id + '/consents', ['GET','POST']], ['consents/' + id, ['DELETE']],
    [root + '/staff/other', []], [root + '/staff/' + id + '/role', []],
  ]) {
    assert.deepEqual(Object.keys(routes).filter(method => allowed(method, path)), verbs, path)
  }
})

test('roster import and report routes accept only their designated methods', () => {
  for (const [path, verbs] of [
    ['seasons/' + id + '/roster-imports', ['POST']],
    ['seasons/' + id + '/roster-imports/preview', ['POST']],
    ...['schedule','standings','player-stats'].map(kind => ['seasons/' + id + '/reports/' + kind, ['GET']]),
    ['games/' + id + '/reports/scoresheet', ['GET']],
    ['seasons/' + id + '/reports/scoresheet', []],
    ['games/' + id + '/reports/schedule', []],
    ['seasons/' + id + '/roster-imports/save', []],
  ]) assert.deepEqual(Object.keys(routes).filter(method => allowed(method,path)),verbs,path)
})
