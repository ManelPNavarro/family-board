import assert from 'node:assert/strict';
import test from 'node:test';

test('grocery checks survive reopening offline and a newer tap wins during sync', async (t) => {
  const values = new Map();
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  const oldWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
    },
    addEventListener() {},
  };
  t.after(() => { globalThis.window = oldWindow; });

  const item = { id: 'item', title: 'Pomes', checked: false };
  const initial = await import('./grocery-cache.js?initial');
  initial.replaceGroceryItems([item]);
  assert.equal(initial.queueGroceryCheck(item.id, true), true);
  await assert.rejects(initial.syncGroceryChecks(), /offline/);

  const reopened = await import('./grocery-cache.js?reopened');
  assert.deepEqual(reopened.getGrocerySnapshot(), { items: [item], checks: [{ id: 'item', checked: true }] });
  let release;
  const patch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const change = JSON.parse(options.body);
    if (change.checked) await new Promise((resolve) => { release = resolve; });
    return Response.json({ item: { ...item, ...change } });
  });
  const syncing = reopened.syncGroceryChecks();
  assert.equal(reopened.queueGroceryCheck(item.id, false), true);
  release();
  await syncing;
  assert.deepEqual(patch.mock.calls.map(({ arguments: [, options] }) => JSON.parse(options.body)), [
    { checked: true }, { checked: false },
  ]);
  assert.deepEqual(reopened.getGrocerySnapshot(), { items: [item], checks: [] });
  const afterSync = await import('./grocery-cache.js?after-sync');
  assert.deepEqual(afterSync.getGrocerySnapshot(), { items: [item], checks: [] });
});
