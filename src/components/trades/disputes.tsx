import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { disputeAction } from "@/app/trades/dispute-actions";
import {seoul,won} from "@/lib/trades";
const names:Record<string,string>={handover_no_show:"첫 인계 노쇼",return_no_show:"반납 노쇼",overdue:"미반납",damage:"훼손",loss:"분실",chat:"채팅·기타 문제"};
export default async function Disputes({id,status,outcome,owner,participant,viewer}:{id:string;status:string;outcome:string|null;owner:boolean;participant:boolean;viewer:string}){
 const db=await createClient();
 const [{data:admin},{data:reports},{data:offer}]=await Promise.all([db.rpc("is_admin"),db.from("reports").select("id,kind,details,status,decision,appeals(id,user_id,reason,reply)").eq("transaction_id",id).order("created_at",{ascending:false}),db.from("rerental_offers").select("*").eq("transaction_id",id).maybeSingle()]);
 const trade=<input type="hidden" name="trade" value={id}/>;
 const notes=<label>내용<textarea name="details" maxLength={2000} required/></label>;
 const active=!["REFUNDED","CANCELLED","DISPUTED","COMPLETED"].includes(status);
 return <>{outcome==="owner_no_show"&&participant&&<section className="trade-card"><h2>합의 재대여</h2>
 {offer?<><p>{seoul(offer.scheduled_at)} · {offer.location} · 할인 대여료 {won(offer.rental_price)}</p>{offer.new_transaction?<Link href={"/trades/"+offer.new_transaction}>재대여 거래 열기</Link>:!owner&&<form action={disputeAction}>{trade}<button name="act" value="accept">할인 조건으로 다시 빌리기</button></form>}</>:owner?<form action={disputeAction}>{trade}<label>교내 장소<input name="location" maxLength={160} required/></label><label>인계 일시 (한국 시간)<input name="at" type="datetime-local" required/></label><button name="act" value="offer">대여료 20% 할인 재대여 제안</button></form>:<p>소유자가 새 약속을 제안할 수 있습니다.</p>}</section>}
 {participant&&active&&<details className="trade-card"><summary>거래 문제 신고</summary><p>사진은 거래 채팅에 첨부해 주세요. 확정 약속에서 7분이 지난 뒤 노쇼를 신고할 수 있어요.</p><form action={disputeAction}>{trade}<label>신고 유형<select name="kind">{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>{notes}<button name="act" value="file">신고 접수</button></form></details>}
 {reports?.map(r=><section key={r.id} className="trade-card"><h2>{names[r.kind]} · {r.status==="open"?"검토 중":"처리 완료"}</h2><p>{r.details}</p>{r.decision&&<p>판단 사유 · {r.decision}</p>}
 {admin&&r.status==="open"&&<form action={disputeAction}>{trade}<input type="hidden" name="report" value={r.id}/><label>검토 결과<select name="resolution"><option value="resume">조정 완료·거래 재개</option>{r.kind==="handover_no_show"&&<><option value="borrower_no_show">대여자 귀책 · 부분 환불</option><option value="owner_no_show">소유자 귀책 · 전액 환불과 경고</option></>}{r.kind==="return_no_show"&&<><option value="return_owner_warning">소유자 경고 후 재조율</option><option value="return_borrower_warning">대여자 경고 후 재조율</option></>}</select></label>{notes}<button name="act" value="resolve">판단 기록 및 처리</button></form>}
 {r.appeals.map(a=><div key={a.id}><p>이의 제기 · {a.reason}</p>{a.reply?<p>운영자 답변 · {a.reply}</p>:admin&&<form action={disputeAction}>{trade}<input type="hidden" name="appeal" value={a.id}/>{notes}<button name="act" value="reply">답변 등록</button></form>}</div>)}
 {r.status==="closed"&&participant&&!r.appeals.some(a=>a.user_id===viewer)&&<details><summary>이의 제기</summary><form action={disputeAction}>{trade}<input type="hidden" name="report" value={r.id}/>{notes}<button name="act" value="appeal">이의 접수</button></form></details>}</section>)}</>;
}
