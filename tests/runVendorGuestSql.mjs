import fs from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const modulePath = process.env.PGLITE_MODULE
const { PGlite } = await import(modulePath ? pathToFileURL(path.resolve(modulePath)).href : '@electric-sql/pglite')
const db = new PGlite()
const directoryOnly = process.env.DIRECTORY_ONLY === '1'
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table public.contacts(name text,email text,department text);
    create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',email_confirmed_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.email() returns text language sql stable as $$ select email from auth.users where id=auth.uid() $$;
    grant usage on schema public,auth to anon,authenticated,service_role;
    alter default privileges in schema public grant all on tables to service_role;
    alter default privileges in schema public grant select,insert,update,delete on tables to authenticated;
  `)
  for (const file of (await fs.readdir(path.join(root, 'supabase/migrations'))).filter(name => /^\d{3,14}_.+\.sql$/.test(name)).sort()) {
    // 028 and the December migration are alternative versions of the same membership setup.
    if (file.startsWith('028_')) continue
    if (directoryOnly && (file.startsWith('20261215131000_') || file.startsWith('20261215132500_'))) continue
    if (file.startsWith('029_')) {
      await db.exec(`insert into auth.users(id,email)
        select ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'fixture'||i||'@example.invalid' from generate_series(1,2) i`)
      await db.exec(await fs.readFile(path.join(root, 'tests/vendorGuestAccess.sql'), 'utf8'))
      await db.exec(await fs.readFile(path.join(root, 'tests/sharedDirectory.sql'), 'utf8'))
      await db.exec(`insert into public.member_directory(owner_id,name,email,kind) select id,email,email,'internal' from auth.users;
        select set_config('app.bootstrap_admin_id','00000000-0000-0000-0000-000000000001',false);`)
    }
    let sql = (await fs.readFile(path.join(root, 'supabase/migrations', file), 'utf8')).replace('create extension if not exists "uuid-ossp";', '')
    if (file.startsWith('20261215131000_')) {
      // This database contains only synthetic Auth users.
      sql = sql.replace(/select set_config\('app\.bootstrap_admin_id', '[0-9a-f-]+', true\);/, "select set_config('app.bootstrap_admin_id', '00000000-0000-0000-0000-000000000001', true);")
    }
    try { await db.exec(sql) } catch (error) { throw new Error(`Migration ${file}: ${error.message}`, { cause: error }) }
  }
  await db.exec(await fs.readFile(path.join(root, 'tests/vendorGuestAccess.sql'), 'utf8'))
  if (!directoryOnly) await db.exec(await fs.readFile(path.join(root, 'tests/appMembership.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/directoryEmployeeFields.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/projectAppearance.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/taskDelayDays.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/sideTasks.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/progressReporting.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/projectDriveMaterials.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/taskReviews.sql'), 'utf8'))
  await db.exec(await fs.readFile(path.join(root, 'tests/vendorGuestDrafts.sql'), 'utf8'))
  console.log('PASS: migrations and SQL regression (directory, guest, membership, appearance, tasks, Drive materials, task reviews, vendor drafts) in disposable PGlite')
} catch (error) {
  console.error(JSON.stringify({ error: error.message, code: error.code, where: error.where }))
  process.exitCode = 1
} finally {
  await db.close()
}
