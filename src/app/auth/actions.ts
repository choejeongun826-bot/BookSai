'use server';
import { redirect } from 'next/navigation';
import {z} from 'zod';
import { createClient } from '@/lib/supabase/server';
import { configured } from '@/lib/supabase/config';

function notice(message:string,signup=false):never {
  redirect('/auth?'+new URLSearchParams({message,...(signup?{mode:'signup'}:{})}));
}
export async function authenticate(form:FormData) {
  const signup=form.get('mode')==='signup';
  if(!configured) notice('학교 인증 서비스를 준비 중입니다.',signup);
  const email=z.email().safeParse(String(form.get('email')||'').trim().toLowerCase());
  const password=String(form.get('password')||'');
  if(!email.success || !password || password.length>128) notice('이메일과 비밀번호를 확인해 주세요.',signup);
  const client=await createClient();
  if(signup) {
    const profile=z.object({nickname:z.string().trim().min(1).max(32),department:z.string().trim().min(1).max(80),university:z.uuid(),terms:z.literal('on')}).safeParse(Object.fromEntries(form));
    if(!profile.success || password.length<10) notice('필수 항목과 10자 이상의 비밀번호를 입력해 주세요.',true);
    const {data}=await client.from('university_domains').select('university_id').eq('domain',email.data.split('@')[1]).eq('university_id',profile.data.university).maybeSingle();
    if(!data) notice('선택한 대학의 학생 이메일을 입력해 주세요.',true);
    const site=process.env.NEXT_PUBLIC_SITE_URL;
    const result=await client.auth.signUp({ email:email.data,password,options:{
      data:{nickname:profile.data.nickname,department:profile.data.department,terms:true},
      ...(site?{emailRedirectTo:new URL('/auth/callback',site).toString()}:{})
    }});
    if(result.error) notice('가입 요청을 처리할 수 없습니다. 잠시 후 다시 시도해 주세요.',true);
    if(result.data.session) redirect('/books');
    notice('학교 이메일에서 인증 링크를 열어 주세요. 인증을 마치면 로그인할 수 있습니다.');
  }
  const {error}=await client.auth.signInWithPassword({email:email.data,password});
  if(error) notice('학교 이메일 인증 여부와 로그인 정보를 확인해 주세요.');
  redirect('/books');
}
export async function logout() {
  const db=await createClient(); const {error}=await db.auth.signOut();
  if(error) notice('로그아웃하지 못했습니다. 다시 시도해 주세요.');
  redirect('/');
}
