'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { createPairingCodes, TTL_MS, MAX_ATTEMPTS } = require('./pairing-codes')

function setup() {
  let time = 0
  const codes = createPairingCodes({ now: () => time })
  return { codes, advance: ms => { time += ms } }
}

const wrong = code => code === '000000' ? '000001' : '000000'

test('no code exists until explicitly issued', () => {
  assert.equal(setup().codes.redeem('000000'), false)
})

test('codes have six digits and can be redeemed only once', () => {
  const { codes } = setup()
  const { code, expiresInMs } = codes.issue()
  assert.match(code, /^[0-9]{6}$/)
  assert.equal(expiresInMs, TTL_MS)
  assert.equal(codes.redeem(code), true)
  assert.equal(codes.redeem(code), false)
})

test('expires at the deadline', () => {
  const { codes, advance } = setup()
  const { code } = codes.issue()
  advance(TTL_MS)
  assert.equal(codes.redeem(code), false)
})

test('valid just before expiry', () => {
  const { codes, advance } = setup()
  const { code } = codes.issue()
  advance(TTL_MS - 1)
  assert.equal(codes.redeem(code), true)
})

test('failed attempts share a single global budget', () => {
  const { codes } = setup()
  const { code } = codes.issue()
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    assert.equal(codes.redeem(wrong(code)), false)
  }
  assert.equal(codes.redeem(code), false)
})

test('malformed input counts toward the attempt budget', () => {
  const { codes } = setup()
  const { code } = codes.issue()
  for (const value of [null, {}, 123456, '１２３４５６', '1234567']) {
    assert.equal(codes.redeem(value), false)
  }
  assert.equal(codes.redeem(code), false)
})

test('cancellation and restart invalidate outstanding codes', () => {
  const { codes } = setup()
  const { code } = codes.issue()
  assert.equal(setup().codes.redeem(code), false)
  codes.cancel()
  assert.equal(codes.redeem(code), false)
})

test('explicit reissue establishes a new attempt budget', () => {
  const { codes } = setup()
  const { code } = codes.issue()
  for (let i = 0; i < MAX_ATTEMPTS; i++) codes.redeem(wrong(code))
  const next = codes.issue()
  assert.equal(codes.redeem(next.code), true)
})
