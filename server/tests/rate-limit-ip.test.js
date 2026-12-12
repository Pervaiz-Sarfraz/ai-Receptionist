const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { getRateLimitKey, normalizeIp } = require('../src/utils/rate-limit-ip');

describe('rate-limit client IP extraction', () => {
  test('uses and validates Cloudflare IPv4 in Worker mode', () => {
    const request = {
      ip: '198.51.100.9',
      headers: {
        'cf-connecting-ip': '203.0.113.10',
        'x-forwarded-for': '192.0.2.99',
      },
    };

    assert.equal(getRateLimitKey(request, { workerMode: true }), '203.0.113.10');
  });

  test('normalizes IPv6 addresses into their /56 subnet', () => {
    const first = normalizeIp('2001:db8:abcd:12ff::1');
    const sameSubnet = normalizeIp('2001:db8:abcd:1201::ffff');
    const anotherSubnet = normalizeIp('2001:db8:abcd:1300::1');

    assert.equal(first, '2001:db8:abcd:1200:0:0:0:0/56');
    assert.equal(sameSubnet, first);
    assert.notEqual(anotherSubnet, first);
  });

  test('normalizes IPv4-mapped IPv6 addresses to IPv4 keys', () => {
    assert.equal(normalizeIp('::ffff:192.0.2.1'), '192.0.2.1');
  });

  test('uses express-rate-limit ipKeyGenerator when the installed package exposes it', () => {
    const request = { headers: { 'cf-connecting-ip': '2001:db8::1' } };
    const generator = (ip) => `helper:${ip}`;

    assert.equal(getRateLimitKey(request, { workerMode: true, ipKeyGenerator: generator }), 'helper:2001:db8::1');
  });

  test('uses Express request.ip outside Worker mode, not a raw forwarded header', () => {
    const request = {
      ip: '198.51.100.9',
      headers: { 'x-forwarded-for': '192.0.2.99' },
    };

    assert.equal(getRateLimitKey(request), '198.51.100.9');
  });

  test('uses a shared fail-closed key when the Worker IP header is missing or invalid', () => {
    assert.equal(getRateLimitKey({ headers: {} }, { workerMode: true }), 'unknown');
    assert.equal(
      getRateLimitKey({ headers: { 'cf-connecting-ip': 'not-an-ip' } }, { workerMode: true }),
      'unknown',
    );
    assert.equal(normalizeIp(undefined), null);
    assert.equal(normalizeIp('192.0.2.1:1234'), null);
    assert.equal(normalizeIp('fe80::1%eth0'), null);
  });
});
