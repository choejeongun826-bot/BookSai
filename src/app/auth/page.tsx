import Link from 'next/link';
import {createClient} from '@/lib/supabase/server';
import {configured} from '@/lib/supabase/config';
import {authenticate,logout} from './actions';

export default async function Auth({searchParams}:{searchParams:Promise<{mode?:string,message?:string}>}) {
  const {mode,message}=await searchParams;
  const signup=mode==='signup';
  const db=configured?await createClient():null;
  const [schools,account]=await Promise.all([db?.from('universities').select('id,name').order('name'),db?.auth.getUser()]);
  return <main className="container max-w-xl"><section className="mx-auto max-w-md space-y-5 rounded-2xl border border-slate-200 p-6">
    <h1 className="text-3xl font-bold">{signup?'학교 이메일로 가입':'책사이 로그인'}</h1>
    {message && <p role="status" className="rounded-xl bg-teal-50 p-3">{message}</p>}
    {!configured ? <p>학교 인증 서비스를 준비 중입니다.</p> : account?.data.user ?
    <><p>{account.data.user.email} 계정으로 로그인했습니다.</p><form action={logout}><button className="primary">로그아웃</button></form></> :
    <><form action={authenticate} className="grid gap-4 [&_input:not([type=checkbox])]:w-full [&_input]:rounded-lg [&_input]:border [&_input]:border-slate-300 [&_input]:p-2 [&_select]:w-full [&_select]:rounded-lg [&_select]:border [&_select]:p-2">
      <input type="hidden" name="mode" value={signup?'signup':'login'}/>
      <label>학교 이메일<input name="email" type="email" autoComplete="email" required placeholder="student@syuin.ac.kr"/></label>
      <label>비밀번호<input name="password" type="password" minLength={signup?10:1} maxLength={128} autoComplete={signup?'new-password':'current-password'} required/></label>
      {signup && <><label>대학교<select name="university" aria-label="대학교" required>{schools?.data?.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>학과<input name="department" maxLength={80} required/></label><label>닉네임<input name="nickname" maxLength={32} required/></label>
      <label className="flex gap-2 items-start"><input type="checkbox" name="terms" required/><span>학교 인증 및 교재 거래를 위해 이메일, 닉네임, 학과를 저장하는 데 동의하며 <Link className="underline" href="/terms">이용약관</Link>과 <Link className="underline" href="/privacy">개인정보처리방침</Link>을 확인했습니다.</span></label></>}
      <button className="primary">{signup?'가입 및 인증 메일 요청':'로그인'}</button>
    </form><Link className="block text-teal-800 underline" href={signup?'/auth':'/auth?mode=signup'}>{signup?'이미 계정이 있어요 · 로그인':'학교 이메일로 가입하기'}</Link></>}
  </section></main>;
}
