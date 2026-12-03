import { NextRequest,NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET(req:NextRequest) {
  const code=req.nextUrl.searchParams.get('code');
  const token_hash=req.nextUrl.searchParams.get('token_hash');
  const client=await createClient();
  const result=code ? await client.auth.exchangeCodeForSession(code) :
    token_hash ? await client.auth.verifyOtp({type:'email',token_hash}) : null;
  // Next may normalize a loopback request URL to localhost. Return to the configured cookie origin.
  const origin=process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
  const path=result && !result.error ? '/books' :
    '/auth?message='+encodeURIComponent('메일 인증 링크가 만료되었거나 이미 사용되었습니다. 로그인 상태를 확인해 주세요.');
  const response=NextResponse.redirect(new URL(path,origin));
  response.headers.set('Cache-Control','private, no-store');
  response.headers.set('Referrer-Policy','no-referrer');
  return response;
}
