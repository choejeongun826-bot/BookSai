import { createClient } from "@/lib/supabase/server";
import { payment,progress,relist } from "@/app/trades/payment-actions";
import { seoul,won } from "@/lib/trades";
type Trade={id:string; status:string;allow_buyout:boolean;proposal_version:number;owner_id:string;borrower_id:string;payment_until:string|null;outcome:string|null;listing_id:string};
export default async function Fulfillment({trade:t,viewer}:{trade:Trade;viewer:string}){
 const db=await createClient(),owner=viewer===t.owner_id, borrower=viewer===t.borrower_id, participant=owner||borrower;
 const [buyout,payments,refunds,settlement,admin,settings,book,handover,returned]=await Promise.all([
  db.from("buyout_requests").select("amount,terms,status").eq("transaction_id",t.id).order("created_at",{ascending:false}).limit(1).maybeSingle(),
  db.from("payments").select("id,purpose,status,amount,created_at").eq("transaction_id",t.id).order("created_at",{ascending:false}),
  db.from("refunds").select("id,amount").eq("transaction_id",t.id),
  db.from("settlements").select("amount,status").eq("transaction_id",t.id).maybeSingle(),db.rpc("is_admin"),
  db.from("trade_settings").select("mock_enabled").single(),db.from("book_listings").select("status,location").eq("id",t.listing_id).maybeSingle(),
  db.from("handover_confirmations").select("user_id,created_at").eq("transaction_id",t.id),
  db.from("return_confirmations").select("user_id,created_at").eq("transaction_id",t.id)
 ]);
 const fields=<><input type="hidden" name="trade" value={t.id}/><input type="hidden" name="version" value={t.proposal_version}/></>;
 const canPay=borrower&&["PAYMENT_PENDING","BUYOUT_APPROVED"].includes(t.status);
 const confirmed=t.status==="RETURN_PENDING"?returned.data:handover.data;
 const confirming=["RESERVED","HANDOVER_PENDING","RETURN_PENDING"].includes(t.status);
 return <><section className="trade-card"><h2>모의 결제 및 정산</h2>
 {canPay&&<>{t.status==="PAYMENT_PENDING"&&t.payment_until&&<p>결제 기한 · {seoul(t.payment_until)}</p>}
 {settings.data?.mock_enabled?<form action={payment}>{fields}<input type="hidden" name="purpose" value={t.status==="BUYOUT_APPROVED"?"buyout":"rental"}/><input type="hidden" name="requestKey" value={crypto.randomUUID()}/><label>모의 결제 결과<select name="result"><option value="success">성공</option><option value="failed">실패</option><option value="cancelled">취소</option></select></label><button>모의 결제 실행</button></form>:<p>이 환경에서는 결제가 비활성 상태입니다.</p>}</>}
 {payments.data?.length?payments.data.map(p=><p key={p.id}>{p.purpose==="rental"?"대여":"인수"} · {won(p.amount)} · {p.status==="success"?"성공":p.status==="failed"?"실패":"취소"}</p>):<p>결제 이력이 없습니다.</p>}
 {refunds.data?.map(r=><p key={r.id}>모의 환불 · {won(r.amount)}</p>)}
 {settlement.data&&<p>소유자 모의 정산 {won(settlement.data.amount)} · {settlement.data.status==="paid"?"완료":t.status==="DISPUTED"?"분쟁 보류":"대기"}</p>}
 {admin.data&&t.status==="SETTLEMENT_PENDING"&&<form action={progress}>{fields}<button name="action" value="settle">모의 정산 완료</button></form>}</section>
 {confirming&&<section className="trade-card"><h2>{t.status==="RETURN_PENDING"?"교내 반납 확인":"교내 인계 확인"}</h2>
 {confirmed?.map(c=><p key={c.user_id}>{c.user_id===t.owner_id?"소유자":"대여자"} 확인 · {seoul(c.created_at)}</p>)}
 {participant&&!confirmed?.some(c=>c.user_id===viewer)&&<form action={progress}>{fields}<button name="action" value={t.status==="RETURN_PENDING"?"return":"handover"}>{t.status==="RETURN_PENDING"?(owner?"반납 수령 확인":"교재 반납 확인"):(owner?"교재 전달 확인":"교재 수령 확인")}</button></form>}
 {t.status==="RESERVED"&&participant&&<form action={progress}>{fields}<button name="action" value="cancel">인계 전 전액 환불 취소에 동의</button></form>}</section>}
 {participant&&t.allow_buyout&&["RENTING","RETURN_PENDING","BUYOUT_REQUESTED","BUYOUT_APPROVED"].includes(t.status)&&<section className="trade-card"><h2>교재 인수</h2>
 {borrower&&["RENTING","RETURN_PENDING"].includes(t.status)?<form action={progress}>{fields}<label>제안하는 추가 인수금 (원)<input name="amount" type="number" required min={0} max={10000000}/></label><label>인수 조건<textarea required name="terms" maxLength={1000}/></label><button name="action" value="request">인수 신청</button></form>:buyout.data&&<><p>추가금 {won(buyout.data.amount)} · {buyout.data.terms}</p><form action={progress}>{fields}{owner&&t.status==="BUYOUT_REQUESTED"&&<button name="action" value="approve">인수 조건 승인</button>}{["BUYOUT_REQUESTED","BUYOUT_APPROVED"].includes(t.status)&&<button name="action" value="decline">인수 제안 종료</button>}</form></>}</section>}
 {owner&&t.outcome==="returned"&&book.data?.status==="available"&&<section className="trade-card"><h2>다음 대여 일정 등록</h2><form action={relist}>{fields}<label>다음 인계 일시 (한국 시간)<input name="available" type="datetime-local" required/></label><label>반납 기한<input name="due" type="date" required/></label><label>교내 장소<input name="location" defaultValue={book.data.location} maxLength={100} required/></label><button>일정 저장</button></form></section>}</>;
}
