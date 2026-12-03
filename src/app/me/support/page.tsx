import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { configured } from "@/lib/supabase/config";
async function send(form:FormData){"use server";const db=await createClient();const {error}=await db.rpc("submit_support",{p_kind:form.get("kind"),p_body:form.get("body")});redirect("/me/support?result="+(error?"retry":"sent"));}
async function answer(form:FormData){"use server";const db=await createClient();const {error}=await db.rpc("answer_support",{p_id:form.get("id"),p_answer:form.get("answer")});redirect("/me/support?result="+(error?"retry":"sent"));}
export default async function Support({searchParams}:{searchParams:Promise<{result?:string}>}){
 if(!configured)redirect("/auth");const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)redirect("/auth");
 const [{data:admin},tickets,{result}]=await Promise.all([db.rpc("is_admin"),db.from("support_requests").select("*").order("created_at",{ascending:false}).limit(100),searchParams]);
 return <section className="legal"><h1>고객지원</h1>{result && <p role="status">{result==="sent"?"접수했습니다.":"처리하지 못했어요. 잠시 후 다시 시도해 주세요."}</p>}
 <form action={send} className="form-stack"><label>문의 유형<select name="kind"><option value="support">이용 문의</option><option value="withdrawal">회원탈퇴 신청</option></select></label><label>내용<textarea name="body" minLength={1} maxLength={2000} required/></label><button className="primary">접수하기</button></form>
 <h2>{admin?"접수된 문의":"내 문의"}</h2>{tickets.error?<p>문의를 불러오지 못했습니다.</p>:tickets.data?.length?tickets.data.map(t=><article className="empty-panel" key={t.id}><b>{t.kind==="withdrawal"?"탈퇴 신청":"이용 문의"}</b><p>{t.body}</p>{t.answer?<p>운영자 답변 · {t.answer}</p>:admin?<form className="form-stack" action={answer}><input type="hidden" name="id" value={t.id}/><label>답변<textarea name="answer" maxLength={2000} required/></label><button className="primary">답변 등록</button></form>:<p>답변 대기 중</p>}</article>):<p>접수된 문의가 없습니다.</p>}</section>;
}
