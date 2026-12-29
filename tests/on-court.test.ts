import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appeared, readLineup, saveLineup, substitute } from '../lib/on-court.ts'

function memoryStorage() {
  const values = new Map<string, string>()
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) }, removeItem: (key: string) => { values.delete(key) } }
}

test('a player comes on directly or for a teammate, who still counts as having played', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].reduce((lineup, id) => substitute(lineup, id), {})
  const changed = substitute(five, 'f', 'b')
  assert.deepEqual(changed, { a: true, b: false, c: true, d: true, e: true, f: true })
  assert.deepEqual(Object.keys(appeared(changed)).sort(), ['a', 'b', 'c', 'd', 'e', 'f'])
  assert.equal(appeared(changed).b, true)
  assert.equal(substitute(changed, 'b', 'f').b, true)
})

test('each account and game keeps its own lineup on the device', () => {
  const storage = memoryStorage()
  saveLineup('game', 'alice', { a: true, b: false }, storage)
  assert.deepEqual(readLineup('game', 'alice', storage), { a: true, b: false })
  assert.deepEqual(readLineup('game', 'bob', storage), {})
  assert.deepEqual(readLineup('other', 'alice', storage), {})
})

test('damaged or blocked storage starts with an empty court', () => {
  for (const saved of ['not json', '[]', 'null', '"x"']) assert.deepEqual(readLineup('g', 'u', { ...memoryStorage(), getItem: () => saved }), {})
  assert.deepEqual(readLineup('g', 'u', { ...memoryStorage(), getItem: () => '{"a":true,"b":"yes"}' }), { a: true })
  const blocked = { getItem: () => { throw Error('blocked') }, setItem: () => { throw Error('blocked') }, removeItem: () => {} }
  assert.deepEqual(readLineup('g', 'u', blocked), {})
  assert.doesNotThrow(() => saveLineup('g', 'u', { a: true }, blocked))
})
