import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { connection } from './config';

export async function createClient() {
  const jar = await cookies();
  const { url, key } = connection();
  return createServerClient(url,key,{ cookies: {
    getAll: () => jar.getAll(),
    setAll(values) {
      // Server Components cannot set cookies. The Next proxy refreshes sessions there.
      try { for (const {name,value,options} of values) jar.set(name,value,options); } catch {}
    }
  }});
}
