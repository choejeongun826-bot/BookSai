import Link from "next/link";
import {notFound,redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {seoul,won,statusName} from "@/lib/trades";
import {suggestedReturnTime} from "@/lib/return-suggestion";
import Chat from "@/components/trades/chat";
import Fulfillment from "@/components/trades/fulfillment";
import Disputes from "@/components/trades/disputes";
import {changeSchedule} from "../actions";
import "../trades.css";

export default async function TradeDetail({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{error?:string}>}) {
  const {id}=await params; const {error}=await searchParams; const db=await createClient();
  const {data:{user}}=await db.auth.getUser(); if(!user) redirect("/auth");
  const {data:t}=await db.from("rental_transactions").select("*").eq("id",id).maybeSingle();
  if(!t) notFound();
  const [{data:a},{data:events},{data:other}]=await Promise.all([
    db.from("appointment_proposals").select("*").eq("transaction_id",id).eq("version",t.proposal_version).single(),
    db.from("transaction_events").select("id,body,created_at").eq("transaction_id",id).order("created_at",{ascending:false}),
    db.rpc("trade_party_names",{p_trade:id})
  ]);
  const owner=user.id===t.owner_id, participant=owner||user.id===t.borrower_id;
  const returning=t.status==="RENTING"||t.status==="RETURN_PENDING";
  const suggestion=returning&&a?suggestedReturnTime(a.scheduled_at,t.return_due):"";
  const fields=<><input type="hidden" name="trade" value={id}/><input type="hidden" name="version" value={t.proposal_version}/></>;
  return <main className="trades"><Link href="/trades">← 내 거래</Link><h1>{t.title}</h1>{error&&<p role="alert">{error}</p>}
    <section className="trade-card"><small>{statusName(t.status)}</small><h2>거래 정보</h2><p>{participant?"거래 상대 · "+(other?.[owner?"borrower":"owner"]??"학교 인증 학생"):"소유자 "+(other?.owner??"학생")+" · 대여자 "+(other?.borrower??"학생")}</p><p>반납 기한 {t.return_due}</p>
    <dl><dt>대여료</dt><dd>{won(t.rental_price)}</dd><dt>플랫폼 수수료</dt><dd>{won(t.platform_fee)}</dd><dt>결제 운영원가 예시</dt><dd>{won(t.operating_fee)}</dd><dt>모의 결제 합계</dt><dd>{won(t.rental_price+t.platform_fee+t.operating_fee)}</dd></dl></section>
    {a&&<section className="trade-card"><h2>{a.purpose==="return"?"반납":"인계"} 일정</h2><p>{seoul(a.scheduled_at)} · {a.location}</p><p>{a.accepted_at?"양측 동의 완료":"제안 확인 대기"}</p>
    {participant&&<><form action={changeSchedule}>{fields}
    {owner&&t.status==="REQUESTED"&&<button name="action" value="approve">대여 신청 승인</button>}
    {["NEGOTIATING","RENTING"].includes(t.status)&&a.proposed_by!==user.id&&!a.accepted_at&&<button name="action" value="accept">이 일정에 동의</button>}
    {["REQUESTED","NEGOTIATING","PAYMENT_PENDING"].includes(t.status)&&<button name="action" value="cancel">{owner?"신청 거절":"신청 취소"}</button>}</form>
    {["NEGOTIATING","PAYMENT_PENDING","RENTING","RETURN_PENDING"].includes(t.status)&&<details><summary>{["RENTING","RETURN_PENDING"].includes(t.status)?"반납 일정 제안":"다른 일정 제안"}</summary><form action={changeSchedule}>{fields}<label>날짜와 시간 (한국 시간)<input type="datetime-local" name="time" defaultValue={suggestion} required/></label><label>교내 장소<input name="location" defaultValue={a.location} maxLength={160} required/></label><button name="action" value="propose">일정 제안 보내기</button></form></details>}</>}</section>}
    <Fulfillment trade={{id:t.id,status:t.status,allow_buyout:t.allow_buyout,proposal_version:t.proposal_version,owner_id:t.owner_id,borrower_id:t.borrower_id,payment_until:t.payment_until,outcome:t.outcome,listing_id:t.listing_id}} viewer={user.id}/>
    <Chat id={id} viewer={user.id} participant={participant}/>
    <Disputes id={id} status={t.status} outcome={t.outcome} owner={owner} participant={participant} viewer={user.id}/>
    <section className="trade-card"><h2>거래 기록</h2>{events?.map(e=><p className="trade-log" key={e.id}>{e.body}<br/><small>{seoul(e.created_at)}</small></p>)}</section></main>;
}
