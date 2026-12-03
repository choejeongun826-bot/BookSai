import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {configured} from "@/lib/supabase/config";
import s from "../admin.module.css";
async function record(form:FormData){"use server";const db=await createClient();const {error}=await db.rpc("record_ad_interest",{
 p_name:form.get("advertiser"),p_school:form.get("school"),p_fee:Number(form.get("fee")),p_duration:Number(form.get("days")),
 p_willing:form.get("willing")==="yes",p_date:form.get("date"),p_reason:form.get("reason")});
 redirect("/admin/pilot?result="+(error?"invalid":"saved"));
}
export default async function Pilot({searchParams}:{searchParams:Promise<{result?:string}>}){
 if(!configured)notFound();const db=await createClient();if((await db.rpc("is_admin")).data!==true)notFound();
 const [feedback,schools,{result}]=await Promise.all([db.rpc("pilot_feedback"),db.from("universities").select("id,name").order("name"),searchParams]);
 if(feedback.error||schools.error)throw Error("설문 지표를 불러오지 못했습니다.");
 const d=feedback.data as {survey:{mock:boolean;responses:number;positive:number}[];advertisers:number;contacted:number};
 return <section className={s.shell}><Link href="/admin">대시보드로 돌아가기</Link><h1 className="text-3xl font-bold">파일럿 참여 의향</h1>
 <section className={s.panel}><h2>재이용 의향 · 목표 70%</h2>{d.survey.map(g=><p key={String(g.mock)}>{g.mock?"모의 거래":"실제 거래"} · {g.responses?((100*g.positive/g.responses).toFixed(1)+"%"):"집계 전"} (긍정 {g.positive}명 / 응답 {g.responses}명)</p>)}</section>
 <section className={s.panel}><h2>유료 광고 의향 · 목표 3곳</h2><p>참여 의향 {d.advertisers}곳 / 단가·기간 확인 {d.contacted}곳</p>
 <form action={record} className={s.form}><label>업체명<input name="advertiser" required maxLength={100}/></label><label>캠퍼스<select name="school">{schools.data.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
 <label>제시한 단가 (원)<input name="fee" type="number" min="1" required/></label><label>광고 기간 (일)<input name="days" type="number" min="1" max="366" required/></label>
 <label>확인일<input name="date" type="date" required/></label><label>응답<select name="willing"><option value="yes">참여 의향 있음</option><option value="no">참여 의향 없음</option></select></label>
 <label>확인 근거<input name="reason" required maxLength={500}/></label><button>응답 기록</button></form></section>{result&&<p role="status">{result==="saved"?"응답을 저장했습니다.":"입력값을 확인하세요."}</p>}</section>;
}
