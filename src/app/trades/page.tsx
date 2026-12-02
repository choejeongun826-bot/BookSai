import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { statusName, won } from "@/lib/trades";
import "./trades.css";

export default async function Trades({searchParams}:{searchParams:Promise<{role?:string}>}) {
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user) redirect("/auth");
  const lending=(await searchParams).role==="owner";
  const {data,error}=await db.from("rental_transactions").select("id,title,status,rental_price,return_due").eq(lending?"owner_id":"borrower_id",user.id).order("updated_at",{ascending:false});
  if(error) throw new Error("거래 목록을 불러오지 못했습니다.");
  return <main className="trades"><h1>내 거래</h1><nav className="trade-tabs"><Link aria-current={!lending?"page":undefined} href="/trades">빌리는 교재</Link><Link aria-current={lending?"page":undefined} href="/trades?role=owner">빌려주는 교재</Link></nav>
    {data.length ? data.map(t=><Link className="trade-card" href={`/trades/${t.id}`} key={t.id}><small>{statusName(t.status)}</small><h2>{t.title}</h2><p>대여료 {won(t.rental_price)} · 반납 기한 {t.return_due}</p></Link>) : <section className="trade-card"><h2>아직 거래가 없습니다</h2><Link href={lending?"/books/new":"/books"}>{lending?"교재 등록하기":"교재 찾기"}</Link></section>}</main>;
}
