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
    rpc(name, args) {
      assert.equal(name, 'update_applicant_application');
      const matches = rows.filter((row) => row.id === args.p_application_id && row.applicant_user_id === args.p_user_id);
      matches.forEach((row) => Object.assign(row, args.p_values));
      return {
        select(value) {
          return {
            maybeSingle: async () => ({
              data: matches[0] ? Object.fromEntries(value.split(', ').map((field) => [field, matches[0][field]])) : null,
              error: null,
            }),
          };
        },
      };
    },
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

test('admin updates use the verified administrator identity, not request-supplied metadata', async () => {
  const calls = [];
  let active = true;
  const supabase = { auth: { getUser: async () => ({ data: { user: { id: 'auth-user' } }, error: null }) } };
  const route = loadTypeScript('src/app/api/applications/[id]/route.ts', {
    'next/server': nextServer,
    '@/lib/supabase-server': { createServerSupabaseClient: async () => supabase },
    '@/lib/active-admin': { findActiveAdmin: async () => active ? { id: 'verified-admin' } : null },
    '@/lib/applicant-server': {
      createApplicantServiceClient: () => ({
        rpc(name, args) {
          calls.push({ name, args });
          return { select() { return this; }, single: async () => ({ data: { id: 'app' }, error: null }) };
        },
      }),
    },
  });
  const request = () => new Request('http://localhost', {
    method: 'PATCH',
    headers: { authorization: 'Bearer token' },
    body: JSON.stringify({ status: 'reviewing', admin_memo: '確認', admin_id: 'forged', update_metadata: { role: 'applicant' } }),
  });
  const params = { params: Promise.resolve({ id: 'app' }) };
  active = false;
  assert.equal((await route.PATCH(request(), params)).status, 403);
  assert.equal(calls.length, 0);
  active = true;
  assert.equal((await route.PATCH(request(), params)).status, 200);
  assert.deepEqual(calls, [{
    name: 'update_admin_application',
    args: { p_application_id: 'app', p_admin_id: 'verified-admin', p_values: { status: 'reviewing', admin_memo: '確認' } },
  }]);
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

test('only active verified admins can request application and account deletion', async () => {
  const id = 'a4e7a948-7ae4-43c2-aeb5-2d880f4c5591';
  let user = null;
  let active = false;
  let result = 'deleted';
  const calls = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: result, error: null };
    },
    from(table) {
      assert.equal(table, 'admin_users');
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: active ? { id: 'admin' } : null, error: null }),
      };
    },
  };
  const route = loadTypeScript('src/app/api/applications/[id]/route.ts', {
    'next/server': nextServer,
    '@/lib/supabase-server': {},
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/active-admin': loadTypeScript('src/lib/active-admin.ts', {
      '@/lib/applicant-identity': loadTypeScript('src/lib/applicant-identity.ts', {}),
    }),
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
  assert.equal(calls.length, 0);
  active = true;
  user.email = 'reserved@applicant.invalid';
  assert.equal((await route.DELETE(request(), params())).status, 403);
  user.email = 'admin@example.test';
  assert.equal((await route.DELETE(request(), params('not-a-uuid'))).status, 400);
  assert.equal((await route.DELETE(request(), params())).status, 200);
  assert.deepEqual(calls, [{ name: 'delete_applicant_application', args: { p_application_id: id } }]);
  result = 'not_found';
  assert.equal((await route.DELETE(request(), params())).status, 404);
  for (const [value, message] of [
    ['admin_account', '管理者と共用'],
    ['shared_account', '他の申請'],
  ]) {
    result = value;
    const response = await route.DELETE(request(), params());
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, new RegExp(message));
  }
});

test('application deletion reports database failures', async () => {
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }) },
    rpc: async () => ({ data: null, error: new Error('database unavailable') }),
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

test('account migration preserves passwords, supports retries, and refuses shared administrators', async () => {
  const identity = loadTypeScript('src/lib/applicant-identity.ts', {});
  const users = [
    { id: 'applicant', email: 'user@example.test', app_metadata: {} },
    { id: 'shared', email: 'admin@example.test', app_metadata: {} },
  ];
  const applications = [{ id: '1', applicant_user_id: 'applicant' }, { id: '2', applicant_user_id: 'shared' }];
  const admins = [{ id: 'admin', user_id: 'shared', email: 'admin@example.test' }];
  const updates = [];
  const supabase = {
    from(table) {
      return {
        select() { return this; },
        order() { return this; },
        range: async () => ({ data: table === 'ifa_applications' ? applications : admins, error: null }),
      };
    },
    auth: { admin: {
      listUsers: async () => ({ data: { users }, error: null }),
      updateUserById: async (id, attributes) => {
        updates.push(attributes);
        Object.assign(users.find((user) => user.id === id), attributes);
        return { error: null };
      },
    } },
  };
  const { main } = loadTypeScript('scripts/migrate-applicant-auth.cjs', {
    '@next/env': { loadEnvConfig() {} },
    '@supabase/supabase-js': { createClient: () => supabase },
    '../src/lib/applicant-identity.ts': identity,
  });
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  const originalLog = console.log;
  console.log = () => {};
  try {
    await assert.rejects(() => main(['--apply']), /shared with an administrator/);
    assert.equal(updates.length, 0);
    applications.pop();
    await main([]);
    assert.equal(updates.length, 0);
    await main(['--apply']);
    assert.equal(updates.length, 1);
    assert.equal(updates[0].email, await identity.applicantAuthEmail('user@example.test'));
    assert.equal(updates[0].app_metadata.applicant_login_email, 'user@example.test');
    assert.ok(!Object.hasOwn(updates[0], 'password'));
    await main(['--apply']);
    assert.equal(updates.length, 1);
  } finally {
    console.log = originalLog;
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousKey;
  }
});

test('new applications send credentials and clean up when delivery fails', async () => {
  const rows = [];
  let createdUsers = 0;
  const deletedUsers = [];
  let failMail = false;
  const sent = [];
  const credentials = [];
  const supabase = {
    auth: { admin: {
      createUser: async (attributes) => {
        createdUsers++;
        credentials.push(attributes);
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
  const { registerApplicantApplication } = loadTypeScript('src/lib/applicant-registration.ts', {
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/email': { sendApplicantEmail: async (...args) => {
      if (failMail) throw new Error('test delivery failure');
      sent.push(args);
    } },
    '@/lib/validation': { generateApplicantPassword: () => 'temporary-secret', isValidEmail: (email) => email.includes('@') },
    '@/lib/applicant-identity': loadTypeScript('src/lib/applicant-identity.ts', {}),
  });
  const body = {
    full_name: 'Applicant', furigana: 'アプリカント', birth_date: '1990-01-01',
    email: 'user@example.test', phone: '123', address: 'Tokyo',
    ifa_type: 'general', compliance_agreed: true,
  };
  const success = await registerApplicantApplication(body);
  assert.deepEqual(success, { success: true, id: 'new-application' });
  assert.equal(rows[0].applicant_user_id, 'new-user');
  const { applicantAuthEmail } = loadTypeScript('src/lib/applicant-identity.ts', {});
  assert.equal(credentials[0].email, await applicantAuthEmail(body.email));
  assert.equal(credentials[0].app_metadata.applicant_login_email, body.email);
  assert.equal(await applicantAuthEmail(' USER@example.test '), credentials[0].email);
  assert.notEqual(await applicantAuthEmail('other@example.test'), credentials[0].email);
  assert.equal(sent[0][0], 'user@example.test');
  assert.match(sent[0][2], /temporary-secret/);
  assert.equal((await registerApplicantApplication(body)).status, 409);
  assert.equal(createdUsers, 1);
  rows[0].applicant_user_id = null;
  const legacyDuplicate = await registerApplicantApplication(body);
  assert.equal(legacyDuplicate.status, 409);
  assert.match(legacyDuplicate.error, /管理者へお問い合わせ/);
  assert.equal(createdUsers, 1);
  rows.length = 0;
  failMail = true;
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal((await registerApplicantApplication(body)).status, 503);
  } finally {
    console.error = originalError;
  }
  assert.equal(rows.length, 0);
  assert.deepEqual(deletedUsers, ['new-user']);
});

test('admin applicant registration requires an active admin and uses the shared registration flow', async () => {
  let user = null;
  let active = false;
  const calls = [];
  const supabase = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
  };
  const route = loadTypeScript('src/app/api/admin/applications/route.ts', {
    'next/server': nextServer,
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/active-admin': { findActiveAdmin: async () => active ? { id: 'admin' } : null },
    '@/lib/applicant-registration': {
      registerApplicantApplication: async (body) => {
        calls.push(body);
        return { success: true, id: 'new-application' };
      },
    },
  });
  const body = { full_name: 'Applicant', email: 'user@example.test' };
  const request = (authorization) => new Request('http://localhost/api/admin/applications', {
    method: 'POST',
    headers: authorization ? { authorization } : {},
    body: JSON.stringify(body),
  });

  assert.equal((await route.POST(request(null))).status, 401);
  user = { id: 'user-1', email: 'admin@example.test', email_confirmed_at: '2026-01-01' };
  assert.equal((await route.POST(request('Bearer token'))).status, 403);
  assert.equal(calls.length, 0);

  active = true;
  const response = await route.POST(request('Bearer token'));
  assert.equal(response.status, 200);
  assert.deepEqual(calls, [body]);
  assert.deepEqual(await response.json(), { status: 'success', data: { id: 'new-application' } });
});

test('admin application filters combine fields before pagination and use Japan time for application dates', async () => {
  const rows = [
    { id: 'match', full_name: '山田太郎', furigana: 'ヤマダ', email: 'user@example.test', phone: '090-1234', address: '東京都', status: 'pending', created_at: '2026-12-01T14:59:59.000Z' },
    { id: 'next-day', full_name: '山田太郎', furigana: 'ヤマダ', email: 'user@example.test', phone: '090-1234', address: '東京都', status: 'pending', created_at: '2026-12-01T15:00:00.000Z' },
    { id: 'previous-day', full_name: '山田太郎', furigana: 'ヤマダ', email: 'user@example.test', phone: '090-1234', address: '東京都', status: 'pending', created_at: '2026-11-30T14:59:59.000Z' },
    { id: 'wrong-status', full_name: '山田太郎', furigana: 'ヤマダ', email: 'user@example.test', phone: '090-1234', address: '東京都', status: 'approved', created_at: '2026-11-30T15:00:00.000Z' },
  ];
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: 'admin' } }, error: null }) },
    from() {
      const filters = [];
      return {
        select() { return this; },
        eq(field, value) { filters.push((row) => row[field] === value); return this; },
        ilike(field, value) { filters.push((row) => row[field].toLowerCase().includes(value.slice(1, -1).toLowerCase())); return this; },
        gte(field, value) { filters.push((row) => row[field] >= value); return this; },
        lt(field, value) { filters.push((row) => row[field] < value); return this; },
        order() { return this; },
        range(start, end) {
          const matches = rows.filter((row) => filters.every((filter) => filter(row)));
          return Promise.resolve({ data: matches.slice(start, end + 1), count: matches.length, error: null });
        },
      };
    },
  };
  const route = loadTypeScript('src/app/api/applications/route.ts', {
    'next/server': nextServer,
    '@/lib/supabase-server': { createServerSupabaseClient: async () => supabase },
    '@/lib/active-admin': { findActiveAdmin: async () => ({ id: 'admin' }) },
    '@/lib/applicant-registration': {},
  });
  const params = new URLSearchParams({
    full_name: '山田', furigana: 'ヤマ', email: 'EXAMPLE', phone: '090',
    address: '東京', status: 'pending', application_date: '2026-12-01',
  });
  const request = (query) => new Request(`http://localhost/api/applications?${query}`, {
    headers: { authorization: 'Bearer test' },
  });
  const response = await route.GET(request(params));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.data.map((row) => row.id), ['match']);
  assert.equal(result.total, 1);
  params.set('full_name', '佐藤');
  assert.equal((await (await route.GET(request(params))).json()).total, 0);
  params.set('application_date', '2026-02-30');
  assert.equal((await route.GET(request(params))).status, 400);
});
