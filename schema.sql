-- CyberSafe Delhi: schema.sql (Postgres / Supabase). Run in the SQL editor.
-- Mongo/Node: same tables become collections; enforce the same rules in middleware.

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  phone text unique,                    -- 10-digit Indian mobile, validated on the client AND server
  role text not null default 'public' check (role in ('public','admin')),
  created_at timestamptz default now()
);
create table alerts (
  id bigint generated always as identity primary key,
  title text not null, details text not null,
  severity text not null default 'mid' check (severity in ('high','mid','low')),
  active boolean default true,
  published_by uuid references profiles, created_at timestamptz default now()
);
create table quiz_attempts (            -- feeds the analytics dashboard
  id bigint generated always as identity primary key,
  user_id uuid references profiles on delete cascade,
  category text not null, score int not null, total int not null default 20,
  risk_level text, created_at timestamptz default now()
);
create table fraud_reports (            -- user_id null = guest report
  id bigint generated always as identity primary key,
  user_id uuid references profiles, fraud_type text, summary text,
  status text default 'new', created_at timestamptz default now()
);
create table audit_log (
  id bigint generated always as identity primary key,
  actor uuid references profiles, action text, detail jsonb, created_at timestamptz default now()
);

-- New signups are ALWAYS 'public'. Admins are promoted by hand:
--   update profiles set role='admin' where id = '<uuid>';
create function handle_new_user() returns trigger language plpgsql security definer as $$
begin
  insert into profiles(id, name, phone)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data->>'name', ''), 'User'),
    nullif(new.raw_user_meta_data->>'phone', '')
  );
  return new;
end $$;
create trigger on_signup after insert on auth.users for each row execute function handle_new_user();

create function is_admin() returns boolean language sql security definer stable as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin') $$;

alter table profiles enable row level security;
alter table alerts enable row level security;
alter table quiz_attempts enable row level security;
alter table fraud_reports enable row level security;
alter table audit_log enable row level security;

create policy "own profile"      on profiles for select using (id = auth.uid() or is_admin());
-- no update policy on profiles: users can never change their own role

create policy "anyone reads alerts" on alerts for select using (active or is_admin());
create policy "admin writes alerts" on alerts for all using (is_admin()) with check (is_admin());

create policy "own attempts"     on quiz_attempts for select using (user_id = auth.uid() or is_admin());
create policy "save own attempt" on quiz_attempts for insert with check (user_id = auth.uid());

create policy "own reports"      on fraud_reports for select using (user_id = auth.uid() or is_admin());
create policy "file report"      on fraud_reports for insert with check (user_id is null or user_id = auth.uid());
create policy "admin triage"     on fraud_reports for update using (is_admin());

create policy "admin reads log"  on audit_log for select using (is_admin());
