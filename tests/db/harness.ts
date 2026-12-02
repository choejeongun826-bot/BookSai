import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

// Exercise the application's actual migrations in PostgreSQL/WASM. Supabase's HTTP services are separate E2E targets.
export async function openTestDatabase(through?:string) {
  const db = new PGlite({extensions:{pgcrypto,pg_trgm}});
  await db.exec(`
    create schema auth; create schema storage; create schema extensions;
    create role anon; create role authenticated; create role service_role bypassrls;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz,
      raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}',
      created_at timestamptz default now(), updated_at timestamptz default now());
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as
      $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
    create function auth.role() returns text language sql stable as $$select current_user::text$$;
    create table storage.buckets(id text primary key,name text,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets,name text,owner uuid,owner_id text,metadata jsonb,unique(bucket_id,name));
    create function storage.foldername(path text) returns text[] language sql immutable as
      $$select (string_to_array(path,'/'))[1:array_length(string_to_array(path,'/'),1)-1]$$;
    create function storage.extension(path text) returns text language sql immutable as $$select substring(path from '[^.]+$')$$;
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to authenticated;
    create publication supabase_realtime;
  `);
  const dir = join(process.cwd(),"supabase","migrations");
  for(const file of (await readdir(dir)).filter(f=>f.endsWith(".sql") && (!through || f<=through)).sort()){
    try {await db.exec(await readFile(join(dir,file),"utf8"));}
    catch(error){await db.close(); throw new Error(file + ": " + (error instanceof Error ? error.message : String(error)));}
  }
  return db;
}
export async function asStudent(db:PGlite,id:string) {
  await db.exec("reset role; set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',json_build_object('sub',$1::text,'role','authenticated')::text,false)",[id]);
}
