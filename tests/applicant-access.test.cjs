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

test('legacy claim requires a valid code and binds it to the authenticated user and email', async () => {
  let parameters;
  let accepted = false;
  const supabase = { rpc: async (name, args) => {
    assert.equal(name, 'claim_applicant_applications');
    parameters = args;
    return { data: accepted, error: null };
  } };
  const route = loadTypeScript('src/app/api/mypage/claim/route.ts', {
    'next/server': nextServer,
    '@/lib/applicant-server': {
      requireApplicant: async () => ({ supabase, user: { id: 'user-1', email: 'user@example.test' } }),
    },
  });
  const request = (code) => new Request('http://localhost', { method: 'POST', body: JSON.stringify({ code }) });
  assert.equal((await route.POST(request('invalid'))).status, 400);
  assert.equal((await route.POST(request('12345678'))).status, 400);
  assert.equal(parameters.p_email, 'user@example.test');
  assert.equal(parameters.p_user_id, 'user-1');
  assert.notEqual(parameters.p_code_hash, '12345678');
  accepted = true;
  assert.equal((await route.POST(request('12345678'))).status, 200);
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

test('existing applicant setup sends a recovery link for an existing account', async () => {
  let mail;
  const supabase = {
    rpc: async () => ({ data: true, error: null }),
    from: () => ({
      select() { return this; }, eq() { return this; }, is() { return this; },
      update() { return this; },
      then(resolve, reject) { return Promise.resolve({ error: null }).then(resolve, reject); },
      limit: async () => ({ data: [{ id: 'legacy' }], error: null }),
    }),
    auth: { admin: {
      createUser: async () => ({ data: { user: null }, error: { code: 'email_exists' } }),
      generateLink: async () => ({ data: { properties: { action_link: 'https://auth.example.test/recovery' } }, error: null }),
    } },
  };
  const route = loadTypeScript('src/app/api/mypage/setup/route.ts', {
    'next/server': nextServer,
    '@/lib/applicant-server': { createApplicantServiceClient: () => supabase },
    '@/lib/email': { sendApplicantEmail: async (...args) => { mail = args; } },
    '@/lib/validation': { generateApplicantPassword: () => 'temporary-secret', isValidEmail: (email) => email.includes('@') },
  });
  const request = new Request('http://localhost', { method: 'POST', body: JSON.stringify({ email: 'user@example.test' }) });
  assert.equal((await route.POST(request)).status, 200);
  assert.equal(mail[0], 'user@example.test');
  assert.match(mail[2], /https:\/\/auth\.example\.test\/recovery/);
  assert.match(mail[2], /確認コード: \d{8}/);
  assert.doesNotMatch(mail[2], /temporary-secret/);
});
