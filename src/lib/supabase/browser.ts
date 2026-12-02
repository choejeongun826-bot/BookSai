import { createBrowserClient } from '@supabase/ssr';
import { connection } from './config';
export function createClient() {
  const { url, key } = connection();
  return createBrowserClient(url,key);
}
