const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadRoute(rows, failCount = false) {
  const filename = path.resolve(__dirname, '../src/app/api/applications/route.ts');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }) },
    from() {
      let status;
      let head = false;
      const query = {
        select(_fields, options) { head = options.head === true; return this; },
        eq(_field, value) { status = value; return this; },
        order() { return this; },
        range(start, end) {
          const matches = rows.filter((row) => !status || row.status === status);
          return Promise.resolve({ data: matches.slice(start, end + 1), count: matches.length, error: null });
        },
        then(resolve, reject) {
          const matches = rows.filter((row) => !status || row.status === status);
          return Promise.resolve({ data: null, count: failCount && head ? null : matches.length, error: failCount && head ? new Error('count failed') : null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const mocks = {
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '@/lib/supabase-server': { createServerSupabaseClient: async () => supabase },
    '@/lib/active-admin': { findActiveAdmin: async () => ({ id: 'admin' }) },
    '@/lib/applicant-registration': {},
  };
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const normalRequire = loaded.require.bind(loaded);
  loaded.require = (id) => Object.hasOwn(mocks, id) ? mocks[id] : normalRequire(id);
  loaded._compile(source, filename);
  return loaded.exports;
}

test('counts all records independently of the selected status and page', async () => {
  const rows = [
    ...Array.from({ length: 25 }, (_, id) => ({ id, status: 'pending' })),
    { id: 25, status: 'approved' },
    { id: 26, status: 'terminated' },
  ];
  const route = loadRoute(rows);
  const request = new Request('http://localhost/api/applications?status=pending&page=2', {
    headers: { authorization: 'Bearer token' },
  });
  const response = await route.GET(request);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.length, 5);
  assert.equal(body.total, 25);
  assert.deepEqual(body.counts, { all: 27, pending: 25, reviewing: 0, approved: 1, on_hold: 0, rejected: 0, terminated: 1 });
});

test('returns an error instead of misleading counts when aggregation fails', async () => {
  const route = loadRoute([], true);
  const response = await route.GET(new Request('http://localhost/api/applications', {
    headers: { authorization: 'Bearer token' },
  }));
  assert.equal(response.status, 500);
});
