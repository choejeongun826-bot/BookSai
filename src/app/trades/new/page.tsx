import { notFound,redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { seoul,won } from "@/lib/trades";
import { requestRental } from "../actions";
import "../trades.css";
export default async function Apply({searchParams}:{searchParams:Promise<{listing?:string;error?:string}>}) {
  const {listing,error}=await searchParams;
  if(!listing) notFound();
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user) redirect("/auth");
  const [{data:l},{data:s},slots]=await Promise.all([
    db.from("book_listings").select("id,owner_id,book_id,rental_price,available_at,location,return_due,status").eq("id",listing).maybeSingle(),
    db.from("trade_settings").select("platform_fee,operating_fee").single(),
    db.rpc("available_handover_slots",{p_listing:listing})
  ]);
  if(!l||!s) notFound();
  if(slots.error)throw Error("인계 후보를 불러오지 못했습니다.");
  const options=(slots.data as {id:string|null;available_at:string;location:string}[]).map(x=>({...x,id:x.id||"primary"}));
  const {data:book}=await db.from("books").select("title").eq("id",l.book_id).single();
  return <main className="trades"><h1>대여 신청</h1>{error&&<p role="alert">{error}</p>}<section className="trade-card">
    <h2>{book?.title}</h2><p>반납 기한 {l.return_due}</p>
    <dl><dt>교재 대여료</dt><dd>{won(l.rental_price)}</dd><dt>플랫폼 수수료</dt><dd>{won(s.platform_fee)}</dd><dt>결제 운영원가 예시</dt><dd>{won(s.operating_fee)}</dd><dt>모의 결제 예정 금액</dt><dd>{won(l.rental_price+s.platform_fee+s.operating_fee)}</dd></dl>
    <form action={requestRental}><input type="hidden" name="listing" value={l.id}/><fieldset><legend>교내 인계 일정 선택</legend>
      {options.length?options.map((x,i)=><label key={x.id}><input type="radio" name="slot" value={x.id} defaultChecked={i===0} required/> {seoul(x.available_at)} · {x.location}</label>):<p>현재 신청 가능한 인계 일정이 없습니다.</p>}
    </fieldset><button disabled={!options.length||l.owner_id===user.id||l.status!=="available"}>이 일정으로 대여 신청</button></form>
  </section></main>;
}
