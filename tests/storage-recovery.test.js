const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '../www/app.js'), 'utf8');
const start = app.indexOf('function readDB(){');
const end = app.indexOf('\nfunction getAccounts()', start);
assert.ok(start >= 0 && end > start, 'storage functions must remain extractable for behavior tests');
const storageSource = app.slice(start, end);

function setup(initialValue, options = {}) {
  let raw = initialValue;
  const storage = {
    getItem() {
      if (options.readError) throw new Error('simulated storage read failure');
      return raw;
    },
    setItem(_key, value) {
      if (options.writeError) throw new Error('simulated storage write failure');
      raw = value;
    }
  };
  const fresh = () => ({
    settings: { name: 'My Business', phone: '' },
    products: [], parties: [], sales: [], purchases: [], payments: [], expenses: [],
    seq: { sale: 1, purchase: 1 }, txnSeq: {}
  });
  const sandbox = {
    dbLoadError: null,
    db: fresh(),
    fresh,
    accountDBKey: () => 'test-account',
    localStorage: storage,
    toast() {},
    renderAll() {}
  };
  vm.runInNewContext(storageSource, sandbox);
  return { sandbox, storage, get raw() { return raw; } };
}

test('valid existing records load and can be saved normally', () => {
  const initial = JSON.stringify({
    settings: { name: 'Seva Hardware' },
    products: [{ id: 'p1' }],
    parties: [{ id: 'c1' }],
    sales: [{ id: 's1' }]
  });
  const env = setup(initial);
  env.sandbox.db = env.sandbox.readDB();
  assert.equal(env.sandbox.db.sales.length, 1);
  assert.equal(env.sandbox.db.settings.name, 'My Business');
  assert.equal(env.sandbox.dbLoadError, null);
  assert.equal(env.sandbox.saveDB(), true);
  assert.equal(JSON.parse(env.raw).sales[0].id, 's1');
});

test('malformed JSON is preserved and normal writes are blocked until explicit restore', () => {
  const env = setup('{broken-json');
  env.sandbox.db = env.sandbox.readDB();
  assert.ok(env.sandbox.dbLoadError);
  assert.equal(env.sandbox.db.sales.length, 0);
  assert.equal(env.sandbox.saveDB(), false);
  assert.equal(env.raw, '{broken-json', 'corrupt bytes must not be overwritten by an ordinary save');

  env.sandbox.db.sales.push({ id: 'restored-sale' });
  assert.equal(env.sandbox.saveDB(true), true, 'only the explicit restore path may replace corrupt storage');
  assert.equal(env.sandbox.dbLoadError, null);
  assert.equal(JSON.parse(env.raw).sales[0].id, 'restored-sale');
});

test('invalid required schema is treated as corruption rather than an empty business', () => {
  const original = JSON.stringify({ sales: [], products: [], parties: 'not-an-array' });
  const env = setup(original);
  env.sandbox.readDB();
  assert.ok(env.sandbox.dbLoadError);
  assert.equal(env.sandbox.saveDB(), false);
  assert.equal(env.raw, original);
});

test('storage read or restore write failures keep the recovery lock active', () => {
  const readFailure = setup(null, { readError: true });
  readFailure.sandbox.readDB();
  assert.ok(readFailure.sandbox.dbLoadError);
  assert.equal(readFailure.sandbox.saveDB(), false);

  const writeFailure = setup('{bad', { writeError: true });
  writeFailure.sandbox.readDB();
  const errorBefore = writeFailure.sandbox.dbLoadError;
  assert.equal(writeFailure.sandbox.saveDB(true), false);
  assert.equal(writeFailure.sandbox.dbLoadError, errorBefore);
  assert.equal(writeFailure.raw, '{bad');
});

test('backup and CSV export are blocked while stored data is unreadable; restore uses explicit replacement', () => {
  assert.match(app, /async function backup\(\)\{if\(dbLoadError\)/);
  assert.match(app, /function csv\(\)\{if\(dbLoadError\)/);
  assert.match(app, /if\(saveDB\(true\)\)location\.reload\(\)/);
  assert.match(app, /db=fresh\(\);dbLoadError=null;/);
  assert.match(app, /if\(dbLoadError\)toast\('Stored data could not be read/);
});
