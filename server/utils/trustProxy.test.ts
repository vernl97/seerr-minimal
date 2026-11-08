import { trustReverseProxy } from '@server/utils/trustProxy';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

describe('trustReverseProxy', () => {
  it('trusts a private socket peer', () => {
    for (const addr of [
      '127.0.0.1',
      '172.18.0.5',
      '::ffff:172.18.0.5',
      '10.1.2.3',
      '192.168.1.10',
      '::1',
      'fd00::1',
    ]) {
      assert.equal(trustReverseProxy(addr, 0), true, addr);
    }
  });

  it('does not trust a public socket peer', () => {
    for (const addr of ['203.0.113.7', '::ffff:8.8.8.8', '2001:db8::1']) {
      assert.equal(trustReverseProxy(addr, 0), false, addr);
    }
  });

  it('trusts only one hop, even when the next one is private', () => {
    assert.equal(trustReverseProxy('192.168.1.10', 1), false);
    assert.equal(trustReverseProxy('172.18.0.5', 2), false);
  });
});
