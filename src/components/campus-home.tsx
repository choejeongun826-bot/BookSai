import Link from "next/link";
import { BadgeCheck, BookOpenCheck, LibraryBig, CalendarClock } from "lucide-react";
import { configured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { HomeHero } from "@/components/home-hero";
import { CatalogCards } from "@/components/catalog-cards";
import type { Listing } from "@/lib/catalog";
import { photos } from "@/lib/catalog-server";
import { CampusAds } from "@/components/ads";

function Welcome(){return <><HomeHero/><section className="welcome"><div><LibraryBig/><h2>우리 학교 교재</h2><p>학교 이메일로 인증하면 같은 학교 학생이 등록한 교재를 볼 수 있어요.</p></div><Link className="primary" href="/auth">학교 계정으로 시작</Link></section>
<div className="how-grid"><article><BookOpenCheck/><h3>동일 판본으로 찾기</h3><p>수업에 필요한 ISBN과 판본을 확인해요.</p></article><article><BadgeCheck/><h3>교내에서 주고받기</h3><p>인증한 학생과 장소와 시간을 정해요.</p></article><article><CalendarClock/><h3>한 학기 후 반납</h3><p>약속한 날 책을 돌려주고 서로 확인해요.</p></article></div></>;}

export default async function CampusHome(){
  if(!configured)return <Welcome/>;
  const db=await createClient();
  const {data:{user}}=await db.auth.getUser();
  if(!user)return <Welcome/>;
  const {data:campus,error:campusError}=await db.rpc("current_university");
  if(campusError)throw new Error("학교 정보를 불러오지 못했습니다.");
  if(!campus)return <Welcome/>;
  const [profile,school,latest,popular,due]=await Promise.all([
    db.from("profiles").select("department").eq("id",user.id).single(),
    db.from("universities").select("name").eq("id",campus).single(),
    db.from("catalog").select("*").eq("university_id",campus).eq("status","available").order("created_at",{ascending:false}).limit(8),
    db.rpc("popular_campus_listings"),
    db.from("rental_transactions").select("id,title,return_due").in("status",["RENTING","RETURN_PENDING","BUYOUT_REQUESTED","BUYOUT_APPROVED"]).or("owner_id.eq."+user.id+",borrower_id.eq."+user.id).order("return_due").limit(1)
  ]);
  if([profile,school,latest,popular,due].some(r=>r.error))throw new Error("캠퍼스 홈을 불러오지 못했습니다.");
  const department=profile.data?.department;
  const related=department?await db.from("catalog").select("*").eq("university_id",campus).eq("department",department).eq("status","available").order("created_at",{ascending:false}).limit(4):null;
  if(related?.error)throw new Error("학과 교재를 불러오지 못했습니다.");
  const sections=[{title:"최근 등록된 교재",path:"/books?available=1",rows:(latest.data||[]) as Listing[]},{title:"우리 학교 인기 교재",path:"/books",rows:(popular.data||[]) as Listing[]},{title:department+" 추천 교재",path:"/books?department="+encodeURIComponent(department||""),rows:(related?.data||[]) as Listing[]}];
  const urls=await photos(db,[...new Set(sections.flatMap(s=>s.rows.map(r=>r.id)))]);
  return <><HomeHero school={school.data?.name}/>{due.data?.[0]&&<Link className="due-banner" href={"/trades/"+due.data[0].id}><CalendarClock/>다가오는 반납 · {due.data[0].title} · {due.data[0].return_due}</Link>}
    <CampusAds placement="home"/>{sections.map((s,i)=>s.rows.length||i===0?<section className="home-section" key={s.title}><div className="section-title"><h2>{s.title}</h2><Link href={s.path}>전체 보기</Link></div>{s.rows.length?<CatalogCards rows={s.rows} urls={urls}/>:<p className="empty-panel">아직 대여 가능한 교재가 없습니다. <Link href="/books/new">첫 교재 등록</Link></p>}</section>:null)}
    <div className="welcome"><div><h2>다 읽은 교재가 있나요?</h2><p>다음 학기에 필요한 학생에게 빌려주세요.</p></div><Link className="primary" href="/books/new">교재 등록</Link></div><CampusAds placement="benefits"/></>;
}
