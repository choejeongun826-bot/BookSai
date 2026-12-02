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
  const [{data:l},{data:s}]=await Promise.all([
    db.from("book_listings").select("id,owner_id,book_id,rental_price,available_at,location,return_due,status").eq("id",listing).maybeSingle(),
    db.from("trade_settings").select("platform_fee,operating_fee").single()
  ]);
  if(!l||!s) notFound();
  const {data:book}=await db.from("books").select("title").eq("id",l.book_id).single();
  return <main className="trades"><h1>대여 신청</h1>{error&&<p role="alert">{error}</p>}<section className="trade-card">
    <h2>{book?.title}</h2><p>{seoul(l.available_at)} · {l.location}</p><p>반납 기한 {l.return_due}</p>
    <dl><dt>교재 대여료</dt><dd>{won(l.rental_price)}</dd><dt>플랫폼 수수료</dt><dd>{won(s.platform_fee)}</dd><dt>결제 운영원가 예시</dt><dd>{won(s.operating_fee)}</dd><dt>모의 결제 예정 금액</dt><dd>{won(l.rental_price+s.platform_fee+s.operating_fee)}</dd></dl>
    <form action={requestRental}><input type="hidden" name="listing" value={l.id}/><button disabled={l.owner_id===user.id||l.status!=="available"}>이 일정으로 대여 신청</button></form>
  </section></main>;
}
