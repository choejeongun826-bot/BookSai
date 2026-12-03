import Link from "next/link";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {configured} from "@/lib/supabase/config";
import {z} from "zod";
async function save(form:FormData){"use server";
 const id=z.uuid().parse(form.get("trade")),answer=z.enum(["yes","no"]).parse(form.get("answer"));
 const db=await createClient();
 const {error}=await db.rpc("survey_reuse",{p_trade:id,p_answer:answer==="yes"});
 redirect("/me/survey?saved="+(error?"0":"1"));
}
export default async function Survey({searchParams}:{searchParams:Promise<{saved?:string}>}){
 if(!configured)redirect("/auth");const db=await createClient();const {data:{user}}=await db.auth.getUser();if(!user)redirect("/auth");
 const [trades,answers,{saved}]=await Promise.all([db.from("rental_transactions").select("id,title,is_mock").or("owner_id.eq."+user.id+",borrower_id.eq."+user.id).in("outcome",["returned","bought_out"]).order("updated_at",{ascending:false}).limit(80),db.from("reuse_surveys").select("is_mock,would_reuse").eq("user_id",user.id),searchParams]);
 if(trades.error || answers.error)throw Error("설문 정보를 불러올 수 없습니다.");
 return <section className="mx-auto grid max-w-lg gap-4"><Link href="/me">마이페이지로 돌아가기</Link><h1 className="text-3xl font-bold">거래 후 설문</h1><p>다음 학기에도 책사이를 이용할 의향이 있나요?</p>
 {trades.data.length?<form action={save} className="grid gap-4"><label>거래<select className="block w-full rounded border p-2" required name="trade">{trades.data.map(t=><option key={t.id} value={t.id}>{t.title} · {t.is_mock?"모의 거래":"실제 거래"}</option>)}</select></label>
 <label><input required type="radio" name="answer" value="yes"/> 다시 이용하고 싶어요</label><label><input required type="radio" name="answer" value="no"/> 다시 이용할 의향이 없어요</label>
 <p className="text-sm">모의 거래와 실제 거래별로 최근 응답 한 건씩 집계합니다.</p><button className="primary">응답 저장</button></form>:<p className="empty-panel">반납 또는 인수를 완료하면 설문에 참여할 수 있어요.</p>}
 {saved&&<p role="status">{saved==="1"?"응답을 저장했습니다.":"응답을 저장하지 못했습니다."}</p>}{answers.data.map(r=><p key={String(r.is_mock)}>{r.is_mock?"모의 거래":"실제 거래"} 응답 · {r.would_reuse?"재이용 의향 있음":"재이용 의향 없음"}</p>)}</section>;
}
