import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as navigation from '../lib/organization-navigation.ts'

const require = createRequire(import.meta.url)
const { NextRequest } = require('next/server')

function load(file, mocks = {}) {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  vm.runInThisContext(`(function (exports, require) { ${outputText}\n})`)(exports, name => mocks[name] ?? require(name))
  return exports
}

test('protected entry uses the request path, ignoring forged headers and internal flight parameters', async () => {
  const { proxy } = load('proxy.ts')
  const request = new NextRequest('https://shotclock.test/manage/teams?search=hawks&_rsc=example', {
    headers: { 'x-shotclock-path': '/account' },
  })
  const response = proxy(request)
  const path = response.headers.get('x-middleware-request-x-shotclock-path')
  assert.equal(path, '/manage/teams?search=hawks')
  assert.ok(response.headers.has('Content-Security-Policy'))
  const { redirectToLogin } = load('lib/auth-redirect.ts', {
    'server-only': {},
    'next/headers': { headers: async () => new Headers({ 'x-shotclock-path': path }) },
    'next/navigation': { redirect: url => { throw new Error(url) } },
    '@/lib/organization-navigation': navigation,
  })
  await assert.rejects(redirectToLogin(), { message: '/login?returnTo=%2Fmanage%2Fteams%3Fsearch%3Dhawks' })
})

test('signed-in visits to login resume only validated destinations', async () => {
  const { default: login } = load('app/login/page.tsx', {
    'next/navigation': { redirect: url => { throw new Error(url) } },
    '@/lib/organization-navigation': navigation,
    '@/lib/auth-server': { sessionState: async () => ({ state: 'authenticated' }) },
    '@/components/auth-layout': {}, '@/components/login-form': {}, '@/components/session-actions': {},
  })
  const visit = returnTo => login({ searchParams: Promise.resolve({ returnTo }) })
  await assert.rejects(visit('/account?tab=email'), { message: '/account?tab=email' })
  await assert.rejects(visit('/setup?step=teams'), { message: '/organizations?returnTo=%2Fsetup%3Fstep%3Dteams' })
  for (const invalid of ['//other.test', ['/account', '/login'], '/login', undefined]) {
    await assert.rejects(visit(invalid), { message: '/organizations' })
  }
})
