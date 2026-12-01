const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');
const { applicantAuthEmail, isInternalEmail } = require('../src/lib/applicant-identity.ts');

async function readAll(query) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await query().range(offset, offset + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function main(args = process.argv.slice(2)) {
  if (args.some((arg) => arg !== '--apply') || args.length > 1) {
    throw new Error('Usage: node scripts\\migrate-applicant-auth.cjs [--apply]');
  }
  loadEnvConfig(process.cwd());
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Supabase URL and service role key are required.');
  }
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const applications = await readAll(() => supabase.from('ifa_applications').select('id,applicant_user_id').order('id'));
  const admins = await readAll(() => supabase.from('admin_users').select('id,user_id,email').order('id'));
  if (admins.some((admin) => isInternalEmail(admin.email))) {
    throw new Error('An administrator uses the reserved applicant domain; migration stopped.');
  }
  const users = [];
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 200) break;
  }

  const accounts = new Map(users.map((user) => [user.id, user]));
  const emails = new Map(users.filter((user) => user.email).map((user) => [user.email.toLowerCase(), user.id]));
  const applicantIds = new Set(applications.map((application) => application.applicant_user_id).filter(Boolean));
  const changes = [];
  for (const id of applicantIds) {
    const user = accounts.get(id);
    if (!user?.email) throw new Error('A linked applicant has no Auth account or email; migration stopped.');
    const originalEmail = user.app_metadata.applicant_login_email || user.email;
    if (typeof originalEmail !== 'string' || isInternalEmail(originalEmail)) {
      throw new Error('An applicant login email is missing or reserved; migration stopped.');
    }
    const normalizedEmail = originalEmail.trim().toLowerCase();
    const internalEmail = await applicantAuthEmail(normalizedEmail);
    if (admins.some((admin) => admin.user_id === id || admin.email.toLowerCase() === user.email.toLowerCase())) {
      throw new Error('An applicant account is shared with an administrator; migration stopped before any changes.');
    }
    const existingId = emails.get(internalEmail);
    if (existingId && existingId !== id) {
      throw new Error('An internal login ID is already in use; migration stopped before any changes.');
    }
    emails.set(internalEmail, id);
    if (user.email.toLowerCase() === internalEmail && user.app_metadata.applicant_login_email === normalizedEmail) continue;
    if (isInternalEmail(user.email)) {
      throw new Error('An internal applicant account has inconsistent metadata; migration stopped.');
    }
    changes.push({ user, normalizedEmail, internalEmail });
  }

  if (!args.includes('--apply')) {
    console.log(`Dry run: ${changes.length} applicant account(s) require migration. No data changed.`);
    return;
  }
  for (const { user, normalizedEmail, internalEmail } of changes) {
    const { error } = await supabase.auth.admin.updateUserById(user.id, {
      email: internalEmail,
      email_confirm: true,
      app_metadata: { ...user.app_metadata, applicant_login_email: normalizedEmail },
    });
    if (error) throw new Error(`Account migration failed for user ${user.id}: ${error.message}. Rerun after resolving the error.`);
  }
  console.log(`Migrated ${changes.length} applicant account(s). Existing passwords were not changed.`);
}

module.exports = { main };

if (require.main === module) {
  main().catch((error) => {
    console.error('Applicant account migration failed:', error.message);
    process.exitCode = 1;
  });
}
