'use strict'

const { randomInt, timingSafeEqual } = require('node:crypto')
const { performance } = require('node:perf_hooks')

const TTL_MS = 5 * 60 * 1000
const MAX_ATTEMPTS = 5

// Internal lifecycle only. Never expose this directly as a LAN endpoint.
// Redeeming a code is not authentication of the transport or of a TLS peer.
// The eventual pairing protocol must establish those properties separately.
function createPairingCodes({ now = () => performance.now() } = {}) {
  let active = null

  function issue() {
    const code = String(randomInt(1000000)).padStart(6, '0')
    active = { code, expiresAt: now() + TTL_MS, attempts: 0 }
    return { code, expiresInMs: TTL_MS }
  }

  function cancel() {
    active = null
  }

  // Synchronous and single-use, even when multiple requests arrive together.
  // The caller must have already established a secure pairing channel.
  function redeem(candidate) {
    if (!active || now() >= active.expiresAt) {
      cancel()
      return false
    }
    active.attempts += 1
    const valid = typeof candidate === 'string' && /^[0-9]{6}$/.test(candidate)
      && timingSafeEqual(Buffer.from(candidate), Buffer.from(active.code))
    if (valid || active.attempts >= MAX_ATTEMPTS) cancel()
    return valid
  }

  return Object.freeze({ issue, cancel, redeem })
}

module.exports = { createPairingCodes, TTL_MS, MAX_ATTEMPTS }
