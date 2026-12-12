const { test } = require('node:test');
const assert = require('node:assert/strict');
const { preservePrecompressedResponse } = require('../src/utils/worker-response');

test('preserves a precompressed Brotli Worker response without re-encoding it', () => {
  class ResponseSpy {
    constructor(body, init) {
      this.body = body;
      this.init = init;
    }
  }

  const body = Buffer.from([0x8b, 0x05, 0x80, 0x01]);
  const headers = new Headers({
    'content-encoding': 'br',
    'content-type': 'application/json',
  });
  const response = { body, headers, status: 200, statusText: 'OK' };
  const result = preservePrecompressedResponse(response, ResponseSpy);

  assert.ok(result instanceof ResponseSpy);
  assert.equal(result.body, body);
  assert.equal(result.init.encodeBody, 'manual');
  assert.equal(result.init.headers.get('content-encoding'), 'br');
  assert.equal(result.init.status, 200);
});

test('leaves uncompressed responses unchanged', () => {
  const response = { body: 'json', headers: new Headers(), status: 200 };
  assert.equal(preservePrecompressedResponse(response), response);
});
