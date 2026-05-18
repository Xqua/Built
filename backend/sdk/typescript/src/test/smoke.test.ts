import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { createBuiltClient } from '../clients/base.js';

test('createBuiltClient returns a client with baseUrl', () => {
  const client = createBuiltClient({ baseUrl: 'http://built.test' });
  assert.equal(client.baseUrl, 'http://built.test');
});

test('createBuiltClient accepts an access token', () => {
  const client = createBuiltClient({
    baseUrl: 'http://built.test',
    accessToken: 'test-token',
  });
  assert.ok(client); // won't throw
});
