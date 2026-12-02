import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { configured,connection } from '@/lib/supabase/config';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!configured) return response;
  const { url,key } = connection();
  const client = createServerClient(url,key,{cookies:{
    getAll: () => request.cookies.getAll(),
    setAll(values) {
      for (const {name,value} of values) request.cookies.set(name,value);
      response = NextResponse.next({request});
      for (const {name,value,options} of values) response.cookies.set(name,value,options);
      response.headers.set('Cache-Control','private, no-store');
    }
  }});
  await client.auth.getClaims();
  return response;
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest).*)'] };
