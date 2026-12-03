import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { configured } from '@/lib/supabase/config';
const text=z.string().trim().min(1).max(2000);
async function send(form:FormData){
  'use server';
  const db=await createClient(),body=text.safeParse(form.get('body'));
  if(!body.success)redirect('/me/support?result=invalid');
  const {error}=await db.rpc('submit_support',{p_kind:'support',p_body:body.data});
  redirect('/me/support?result='+(error?'retry':'sent'));
}
async function answer(form:FormData){
  'use server';
  const db=await createClient(),id=z.uuid().safeParse(form.get('id')),body=text.safeParse(form.get('answer'));
  if(!id.success||!body.success)redirect('/me/support?result=invalid');
  const {error}=await db.rpc('answer_support',{p_id:id.data,p_answer:body.data});
  redirect('/me/support?result='+(error?'retry':'answered'));
}
export default async function Support({searchParams}:{searchParams:Promise<{result?:string}>}){
 if(!configured)redirect('/auth');const db=await createClient();
 if(!(await db.auth.getUser()).data.user)redirect('/auth');
 const [{data:admin},tickets,{result}]=await Promise.all([db.rpc('is_admin'),db.from('support_requests').select('id,kind,body,answer,created_at').order('created_at',{ascending:false}).limit(100),searchParams]);
 const messages:Record<string,string>={sent:'문의를 접수했습니다.',answered:'답변을 등록했습니다.',retry:'처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',invalid:'1~2,000자로 입력해 주세요.'};
 return <section className="legal"><h1>고객지원</h1>{result&&<p role="status">{messages[result]}</p>}<p>거래 신고와 이의 제기는 <Link href="/trades">내 거래</Link>에서, 회원탈퇴는 <Link href="/me/close">탈퇴 페이지</Link>에서 진행할 수 있습니다.</p>
 <form action={send} className="form-stack"><label>문의 내용<textarea name="body" minLength={1} maxLength={2000} required/></label><button className="primary">문의 접수</button></form>
 <h2>{admin?'접수된 문의':'내 문의'}</h2>{tickets.error?<p>문의를 불러오지 못했습니다.</p>:tickets.data?.length?tickets.data.map(t=><article className="empty-panel" key={t.id}><b>{t.kind==='withdrawal'?'탈퇴 문의':'이용 문의'}</b><p>{t.body}</p>{t.answer?<p>운영자 답변 · {t.answer}</p>:admin?<form className="form-stack" action={answer}><input type="hidden" name="id" value={t.id}/><label>답변<textarea name="answer" maxLength={2000} required/></label><button className="primary">답변 등록</button></form>:<p>답변 대기 중</p>}</article>):<p>접수된 문의가 없습니다.</p>}</section>;
}
