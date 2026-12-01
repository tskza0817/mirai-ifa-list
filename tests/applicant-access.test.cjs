const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadTypeScript(relativePath, mocks) {
  const filename = path.resolve(__dirname, '..', relativePath);
  const source = fs.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  const normalRequire = loaded.require.bind(loaded);
  loaded.require = (id) => Object.hasOwn(mocks, id) ? mocks[id] : normalRequire(id);
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const nextServer = {
  NextResponse: { json: (body, options) => Response.json(body, options) },
};

function createDatabase(rows) {
  return {
    from(table) {
      assert.equal(table, 'ifa_applications');
      const filters = [];
      let updates;
      let fields;
      const query = {
        update(value) { updates = value; return this; },
        select(value) { fields = value; return this; },
        eq(key, value) { filters.push((row) => row[key] === value); return this; },
        is(key, value) { filters.push((row) => row[key] === value); return this; },
        execute() {
          const matches = rows.filter((row) => filters.every((filter) => filter(row)));
          if (updates) matches.forEach((row) => Object.assign(row, updates));
          const data = fields ? matches.map((row) => Object.fromEntries(
            fields.split(', ').map((field) => [field, row[field]])
          )) : matches;
          return { data, error: null };
        },
        then(resolve, reject) { return Promise.resolve(this.execute()).then(resolve, reject); },
        order() { return Promise.resolve(this.execute()); },
        maybeSingle() {
          const result = this.execute();
          return Promise.resolve({ ...result, data: result.data[0] || null });
        },
      };
      return query;
    },
  };
}

const fields = 'id, created_at, updated_at, full_name, furigana, birth_date, email, phone, postal_code, address, current_affiliation, career_summary, ifa_type, status';

function application(id, email, owner) {
  return {
    id, email, applicant_user_id: owner, full_name: 'Applicant', furigana: 'アプリカント',
    birth_date: '1990-01-01', phone: '123', postal_code: null, address: 'Tokyo',
    current_affiliation: null, career_summary: null, ifa_type: 'general',
    status: 'pending', admin_memo: 'private',
  };
}

test('only returns owned applications and never exposes unlinked applications or admin notes', async () => {
  const rows = [
    application('owned', 'changed@example.test', 'user-1'),
    application('legacy', 'user@example.test', null),
    application('other', 'user@example.test', 'user-2'),
  ];
  const supabase = createDatabase(rows);
  const route = loadTypeScript('src/app/api/mypage/applications/route.ts', {
    'next/server': nextServer,
    '@/lib/applicant-server': {
      applicantFields: fields,
      requireApplicant: async () => ({ supabase, user: { id: 'user-1', email: 'user@example.test' } }),
    },
  });
  const response = await route.GET(new Request('http://localhost/api/mypage/applications'));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.data.map((item) => item.id), ['owned']);
  assert.equal(rows[1].applicant_user_id, null);
  assert.equal(rows[2].applicant_user_id, 'user-2');
  assert.ok(body.data.every((item) => !('admin_memo' in item)));
});

test('applicants cannot edit another application or alter status and admin notes', async () => {
  const rows = [application('own', 'user@example.test', 'user-1'), application('other', 'other@example.test', 'user-2')];
  const supabase = createDatabase(rows);
  const route = loadTypeScript('src/app/api/mypage/applications/[id]/route.ts', {
    'next/server': nextServer,
    '@/lib/applicant-server': {
      applicantFields: fields,
      requireApplicant: async () => ({ supabase, user: { id: 'user-1' } }),
    },
    '@/lib/validation': { isValidEmail: (email) => email.includes('@') },
  });
  const body = {
    full_name: 'Updated', furigana: '更新', birth_date: '1990-01-01',
    email: 'contact@example.test', phone: '123', postal_code: '', address: 'Tokyo',
    current_affiliation: '', career_summary: '', ifa_type: 'general',
    status: 'approved', admin_memo: 'overwritten',
  };
  const request = () => new Request('http://localhost', { method: 'PATCH', body: JSON.stringify(body) });
  const denied = await route.PATCH(request(), { params: Promise.resolve({ id: 'other' }) });
  assert.equal(denied.status, 404);
  assert.equal(rows[1].full_name, 'Applicant');
  const updated = await route.PATCH(request(), { params: Promise.resolve({ id: 'own' }) });
  assert.equal(updated.status, 200);
  assert.equal(rows[0].email, 'contact@example.test');
  assert.equal(rows[0].status, 'pending');
  assert.equal(rows[0].admin_memo, 'private');
});

test('management API requires a verified active owner', async () => {
  let user = null;
  let active = true;
  const supabase = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle: async () => ({ data: active ? { id: 'owner' } : null, error: null }),
    }),
  };
  const { requireAdminOwner } = loadTypeScript('src/lib/admin-owner.ts', {
    'next/server': nextServer,
    '@supabase/supabase-js': { createClient: () => supabase },
  });
  const request = new Request('http://localhost', { headers: { authorization: 'Bearer test' } });
  assert.equal((await requireAdminOwner(request)).error.status, 401);
  user = { email: 'other@example.test', email_confirmed_at: '2026-01-01' };
  assert.equal((await requireAdminOwner(request)).error.status, 403);
  user = { email: 't-aoki@onefp.co.jp', email_confirmed_at: null };
  assert.equal((await requireAdminOwner(request)).error.status, 403);
  user.email_confirmed_at = '2026-01-01';
  active = false;
  assert.equal((await requireAdminOwner(request)).error.status, 403);
  active = true;
  assert.equal((await requireAdminOwner(request)).supabase, supabase);
});

test('only active verified admins can delete an application, without deleting its account', async () => {
  const id = 'a4e7a948-7ae4-43c2-aeb5-2d880f4c5591';
  const rows = [application(id, 'user@example.test', 'applicant-user')];
  let user = null;
  let active = false;
  const authDeletes = [];
  const supabase = {
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      admin: { deleteUser: async (userId) => authDeletes.push(userId) },
    },
    from(table) {
      if (table === 'admin_users') {
        return {
          select() { return this; },
          eq() { return this; },
          maybeSingle: async () => ({ data: active ? { id: 'admin' } : null, error: null }),
        };
      }
      assert.equal(table, 'ifa_applications');
      let selectedId;
      return {
        delete() { return this; },
        eq(key, value) { assert.equal(key, 'id'); selectedId = value; return this; },
        select() { return this; },
        maybeSingle: async () => {
          const index = rows.findIndex((row) => row.id === selectedId);
          if (index < 0) return { data: null, error: null };
          rows.splice(index, 1);
          return { data: { id: selectedId }, error: null };
        },
      };
    },
  };
  const route = loadTypeScript('src/app/api/applications/[id]/route.ts', {
    'next/server': nextServer,
    '@/lib/supabase-server': {},
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/active-admin': loadTypeScript('src/lib/active-admin.ts', {}),
  });
  const request = (token = true) => new Request('http://localhost', {
    method: 'DELETE', headers: token ? { authorization: 'Bearer test' } : {},
  });
  const params = (value = id) => ({ params: Promise.resolve({ id: value }) });
  assert.equal((await route.DELETE(request(false), params())).status, 401);
  assert.equal((await route.DELETE(request(), params())).status, 401);
  user = { id: 'admin-user', email: 'admin@example.test', email_confirmed_at: null };
  active = true;
  assert.equal((await route.DELETE(request(), params())).status, 403);
  user.email_confirmed_at = '2026-01-01';
  active = false;
  assert.equal((await route.DELETE(request(), params())).status, 403);
  assert.equal(rows.length, 1);
  active = true;
  assert.equal((await route.DELETE(request(), params('not-a-uuid'))).status, 400);
  assert.equal((await route.DELETE(request(), params())).status, 200);
  assert.equal(rows.length, 0);
  assert.deepEqual(authDeletes, []);
  assert.equal((await route.DELETE(request(), params())).status, 404);
});

test('application deletion reports database failures', async () => {
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }) },
    from: () => ({
      delete() { return this; }, eq() { return this; }, select() { return this; },
      maybeSingle: async () => ({ data: null, error: new Error('database unavailable') }),
    }),
  };
  const route = loadTypeScript('src/app/api/applications/[id]/route.ts', {
    'next/server': nextServer,
    '@/lib/supabase-server': {},
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/active-admin': { findActiveAdmin: async () => ({ id: 'admin' }) },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await route.DELETE(new Request('http://localhost', {
      method: 'DELETE', headers: { authorization: 'Bearer test' },
    }), { params: Promise.resolve({ id: 'a4e7a948-7ae4-43c2-aeb5-2d880f4c5591' }) });
    assert.equal(response.status, 500);
  } finally {
    console.error = originalError;
  }
});

test('new applications send credentials and clean up when delivery fails', async () => {
  const rows = [];
  let createdUsers = 0;
  const deletedUsers = [];
  let failMail = false;
  const sent = [];
  const supabase = {
    auth: { admin: {
      createUser: async () => {
        createdUsers++;
        return { data: { user: { id: 'new-user' } }, error: null };
      },
      deleteUser: async (id) => { deletedUsers.push(id); return { error: null }; },
    } },
    from() {
      let action;
      let inserted;
      return {
        select() { return this; },
        eq() { return this; },
        limit: async () => ({ data: rows, error: null }),
        insert(value) { action = 'insert'; inserted = value; return this; },
        delete() { action = 'delete'; return this; },
        single: async () => {
          rows.push({ id: 'new-application', ...inserted });
          return { data: rows[0], error: null };
        },
        then(resolve, reject) {
          if (action === 'delete') rows.length = 0;
          return Promise.resolve({ error: null }).then(resolve, reject);
        },
      };
    },
  };
  const route = loadTypeScript('src/app/api/applications/route.ts', {
    'next/server': nextServer,
    '@/lib/supabase-server': {},
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/email': { sendApplicantEmail: async (...args) => {
      if (failMail) throw new Error('test delivery failure');
      sent.push(args);
    } },
    '@/lib/validation': { generateApplicantPassword: () => 'temporary-secret', isValidEmail: (email) => email.includes('@') },
    '@/lib/active-admin': {},
  });
  const body = {
    full_name: 'Applicant', furigana: 'アプリカント', birth_date: '1990-01-01',
    email: 'user@example.test', phone: '123', address: 'Tokyo',
    ifa_type: 'general', compliance_agreed: true,
  };
  const request = () => new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) });

  const success = await route.POST(request());
  assert.equal(success.status, 200);
  assert.equal(rows[0].applicant_user_id, 'new-user');
  assert.equal(sent[0][0], 'user@example.test');
  assert.match(sent[0][2], /temporary-secret/);
  assert.equal((await route.POST(request())).status, 409);
  assert.equal(createdUsers, 1);
  rows[0].applicant_user_id = null;
  const legacyDuplicate = await route.POST(request());
  assert.equal(legacyDuplicate.status, 409);
  assert.match((await legacyDuplicate.json()).error, /管理者へお問い合わせ/);
  assert.equal(createdUsers, 1);
  rows.length = 0;
  failMail = true;
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal((await route.POST(request())).status, 503);
  } finally {
    console.error = originalError;
  }
  assert.equal(rows.length, 0);
  assert.deepEqual(deletedUsers, ['new-user']);
});
