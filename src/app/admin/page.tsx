import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { manage, saveAd } from "./actions";
import { isLocalDemo } from "./demo/runtime";
import s from "./admin.module.css";

const tabs = { overview:"대시보드",members:"회원",books:"교재·가격",trades:"거래·분쟁",ads:"캠퍼스 광고",settings:"학교 설정",audit:"감사 기록" };
type Tab = keyof typeof tabs;
type Query = { section?:string; q?:string; notice?:string };
type School = { id:string; name:string };
type Stats = Record<"requests"|"ongoing"|"late"|"completed"|"returned"|"return_base"|"handed_over"|"paid"|"traded_listings"|"gross"|"refunds"|"fees"|"costs"|"pending"|"settled",number> & { mock:boolean };
type Dashboard = { members:number; verified:number; listings:number; advertising:number; schools:{name:string;members:number}[]; trades:Stats[] };
type Ad = { id:string; title:string; advertisers:{name:string}|null; university_id:string; target_url:string; placement:string; starts_on:string; ends_on:string; fee:number; active:boolean };
type Db = Awaited<ReturnType<typeof createClient>>;
function amount(value:number) { return Number(value).toLocaleString("ko-KR")+"원"; }
function ratio(a:number,b:number) { return b ? (100*a/b).toFixed(1)+"%" : "집계 전"; }
function Cards({ entries }: {entries:[string,string|number][]}) { return <dl className={s.cards}>{entries.map(([label,value])=><div className={s.metric} key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>; }
function Field({ name,label,children,...props }: {name:string;label:string;children?:ReactNode;type?:string;defaultValue?:string|number;min?:string;maxLength?:number;accept?:string;required?:boolean}) {
  return <label>{label}{children || <input required name={name} {...props} />}</label>;
}
function SchoolSelect({ schools,value }: {schools:School[];value?:string}) {
  return <label>대학교<select name="school" required defaultValue={value}>{schools.map(school=><option value={school.id} key={school.id}>{school.name}</option>)}</select></label>;
}
function Reason(){ return <Field name="reason" label="처리 사유" maxLength={500} />; }
function Op({ kind,section,children,title }: {kind:string;section:Tab;children:ReactNode;title:string}) {
  return <form action={manage} className={s.form}><input type="hidden" name="kind" value={kind}/><input type="hidden" name="section" value={section}/>{children}<Reason/><button>{title}</button></form>;
}
function Search({ section,query,label }: {section:Tab;query:string;label:string}) {
  return <form className={s.form}><input type="hidden" name="section" value={section}/><Field name="q" label={label} required={false} defaultValue={query} maxLength={100}/><button>검색</button></form>;
}
function Empty(){ return <p className={s.muted}>표시할 항목이 없습니다.</p>; }
async function Overview({ db }: {db:Db}){
  const {data,error} = await db.rpc("admin_dashboard");
  if(error) throw new Error("관리 지표를 조회할 수 없습니다.");
  const d = data as Dashboard;
  return <><Cards entries={[["전체 회원",d.members],["인증 학생 · 목표 100명",d.verified],["교재 · 목표 100권",d.listings],["활성 광고 계약액",amount(d.advertising)]]}/>
    <section className={s.panel}><h2>학교별 회원</h2>{d.schools.map(u=><p key={u.name}>{u.name} · {u.members}명</p>)}</section>
    {d.trades.map(t=><section key={String(t.mock)} className={s.panel}><h2>{t.mock?"모의 거래":"실제 거래"}</h2><Cards entries={[
      ["신청 수",t.requests],["대여 진행 중",t.ongoing],["반납 지연",t.late],["완료 건수",t.completed],
      ["양측 인계 완료 · 목표 30건",t.handed_over],["인계된 매물 비율 · 목표 30%",ratio(t.traded_listings,d.listings)],["거래 완료율 · 목표 90%",ratio(t.completed,t.paid)],
      ["정상 반납률 · 목표 95%",ratio(t.returned,t.return_base)],["총 결제액",amount(t.gross)],["환불액",amount(t.refunds)],
      ["플랫폼 수수료",amount(t.fees)],["결제 운영원가",amount(t.costs)],["정산 대기",amount(t.pending)],["정산 완료",amount(t.settled)]
    ]}/><small>정상 반납률은 반납 기한이 도래한 대여 중 기한 안에 양측이 반납을 확인한 비율입니다. 합의 인수 건은 제외합니다.</small></section>)}
    <Link className={s.action} href="/admin/pilot">재이용 및 유료 광고 참여 의향 보기</Link></>;
}
async function Members({db,q,schools}:{db:Db;q:string;schools:School[]}) {
  let req=db.from("profiles").select("id,nickname,department,university_id,school_verifications(method),listing_restrictions(reason)").order("created_at",{ascending:false}).limit(50);
  if(q) req=req.ilike("nickname","%"+q+"%");
  const {data,error}=await req;
  if(error) throw new Error("회원을 조회할 수 없습니다.");
  return <section className={s.panel}><h2>회원 관리</h2><Search section="members" query={q} label="닉네임"/>
    {data.length===0 && <Empty/>}{data.map(m=><details key={m.id}><summary>{m.nickname} · {m.department || "학과 미등록"}</summary>
      <p>{schools.find(u=>u.id===m.university_id)?.name||"소속 학교 미확인"} · {Object.values(m.school_verifications||{}).length?"인증됨":"미인증"} · {Object.values(m.listing_restrictions||{}).length?"등록 제한":"등록 가능"}</p>
      <Op kind="verify" section="members" title="학교 인증 승인"><input type="hidden" name="member" value={m.id}/><SchoolSelect schools={schools} value={m.university_id}/></Op>
      {["restrict","unrestrict"].map(kind=><Op key={kind} kind={kind} section="members" title={kind==="restrict"?"신규 등록 제한":"등록 제한 해제"}><input type="hidden" name="member" value={m.id}/></Op>)}
    </details>)}</section>;
}
async function Books({db,q}:{db:Db;q:string}) {
  let req=db.from("books").select("id,isbn,title,edition,book_listings(id,status),book_price_reviews(reference_price)").order("created_at",{ascending:false}).limit(50);
  if(q) req = /^\d+$/.test(q)?req.eq("isbn",q):req.ilike("title","%"+q+"%");
  const {data,error}=await req;if(error)throw new Error("교재를 조회할 수 없습니다.");
  return <section className={s.panel}><h2>교재와 가격 근거</h2><Search section="books" query={q} label="제목 또는 ISBN"/>{!data.length&&<Empty/>}
    {data.map(b=><details key={b.id}><summary>{b.title} · {b.edition}</summary><p>ISBN {b.isbn}</p>
      {b.book_listings.map(l=><div key={l.id}><Link href={"/books/"+l.id}>매물 사진과 정보 보기 · {l.status}</Link>
        {["available","hidden","price_review"].includes(l.status)&&<Op kind={l.status==="hidden"?"restore_listing":"hide_listing"} section="books" title={l.status==="hidden"?"매물 공개":"매물 숨기기"}><input type="hidden" name="listing" value={l.id}/></Op>}</div>)}
      <Op kind="price" section="books" title="기준가 확정"><input type="hidden" name="book" value={b.id}/><Field name="price" label="중고 기준가격 (원)" type="number" min="1"/></Op>
      <Op kind="sample" section="books" title="자료 등록"><input type="hidden" name="book" value={b.id}/><Field name="price" label="가격 (원)" type="number" min="1"/>
        <Field name="source" label="출처"/><Field name="source_ref" label="자료 식별자"/><Field name="observed_on" label="확인 날짜" type="date"/>
        <label>가격 종류<select name="price_type"><option value="sold">실거래</option><option value="asking">판매 호가</option></select></label></Op>
    </details>)}</section>;
}
async function Trades({db,q}:{db:Db;q:string}) {
  let req=db.from("rental_transactions").select("id,status,created_at,return_due,reports(id,kind,status,appeals(id,reason,reply))").order("updated_at",{ascending:false}).limit(75);
  if(q) req=/^[0-9a-f-]{36}$/i.test(q)?req.eq("id",q):req.eq("status",q.toUpperCase());
  const {data,error}=await req;if(error)throw new Error("거래 기록을 조회할 수 없습니다.");
  return <section className={s.panel}><h2>거래·분쟁 관리</h2><Search section="trades" query={q} label="거래 ID 또는 상태 코드"/>{!data.length&&<Empty/>}
    {data.map(t=><div className={s.item} key={t.id}><Link href={"/trades/"+t.id}>{t.id.slice(0,8)} · {t.status}</Link><span>반납 기한 {t.return_due}</span>
      {t.reports.map(r=><span key={r.id}>{r.kind} · {r.status} {r.appeals.length>0 && " · 이의 제기 "+r.appeals.length+"건"}</span>)}</div>)}</section>;
}
function AdForm({schools,ad}:{schools:School[];ad?:Ad}) {
  return <form action={saveAd} className={s.form}><input type="hidden" name="id" value={ad?.id||""}/>
    <Field name="advertiser" label="광고주" defaultValue={ad?.advertisers?.name} maxLength={100}/><Field name="title" label="광고 제목" defaultValue={ad?.title} maxLength={100}/>
    <Field name="banner" label="배너 이미지 · 최대 2MB" type="file" required={!ad} accept="image/png,image/jpeg,image/webp"/>
    <Field name="url" label="연결 주소 (HTTPS)" type="url" defaultValue={ad?.target_url}/><SchoolSelect schools={schools} value={ad?.university_id}/>
    <label>노출 위치<select name="placement" defaultValue={ad?.placement}><option value="home">홈</option><option value="search">교재 검색</option><option value="benefits">캠퍼스 혜택</option></select></label>
    <Field name="start" label="시작일" type="date" defaultValue={ad?.starts_on}/><Field name="end" label="종료일" type="date" defaultValue={ad?.ends_on}/>
    <Field name="fee" label="계약 광고비 (원)" type="number" min="0" defaultValue={ad?.fee}/><label><input type="checkbox" name="active" defaultChecked={ad?.active}/>노출 활성화</label><Reason/><button>광고 저장</button>
  </form>;
}
async function Ads({db,schools}:{db:Db;schools:School[]}) {
  const [ads,stats]=await Promise.all([db.from("advertisements").select("*,advertisers(name)").order("created_at",{ascending:false}).limit(100),db.rpc("admin_ad_stats")]);
  if(ads.error||stats.error)throw new Error("광고를 조회할 수 없습니다.");
  const totals=stats.data as {ad_id:string;impressions:number;clicks:number;reach:number}[];
  return <><section className={s.panel}><h2>광고 등록</h2><AdForm schools={schools}/></section><section className={s.panel}><h2>등록된 광고</h2>{!ads.data.length&&<Empty/>}
    {(ads.data as Ad[]).map(a=>{const t=totals.find(t=>t.ad_id===a.id);return <details key={a.id}><summary>{a.title} · {a.starts_on} ~ {a.ends_on}</summary>
      {t&&<p>노출 {t.impressions} · 클릭 {t.clicks} · 도달 {t.reach}명 · 클릭률 {ratio(t.clicks,t.impressions)} · 계약 광고비 {amount(a.fee)}</p>}
      <AdForm schools={schools} ad={a}/></details>;})}</section></>;
}
async function Settings({db,schools}:{db:Db;schools:School[]}) {
  const [{data,error},settings]=await Promise.all([db.from("university_domains").select("domain,university_id").order("domain"),db.from("trade_settings").select("*").single()]);if(error||settings.error)throw new Error("학교 설정을 읽을 수 없습니다.");
  return <section className={s.panel}><h2>학교별 인증 도메인과 인계 장소</h2>
    {data.map(d=><details key={d.domain}><summary>{schools.find(u=>u.id===d.university_id)?.name} · {d.domain}</summary><Op kind="remove_domain" section="settings" title="도메인 해제"><input type="hidden" name="school" value={d.university_id}/><input type="hidden" name="value" value={d.domain}/></Op></details>)}
    <Op kind="domain" section="settings" title="도메인 등록"><SchoolSelect schools={schools}/><Field name="value" label="확인된 학생 이메일 도메인"/></Op>
    <Op kind="location" section="settings" title="인계 장소 등록"><SchoolSelect schools={schools}/><Field name="value" label="교내 장소명"/></Op>
    <h2>결제 대기 및 모의 환불 정책</h2><Op kind="pricing_settings" section="settings" title="정책 저장">
    <Field name="payment_minutes" label="결제 유효시간 (분)" type="number" min="1" defaultValue={settings.data.payment_minutes}/>
    <Field name="operating_fee" label="운영원가 예시 (원)" type="number" min="0" defaultValue={settings.data.operating_fee}/>
    <label><input type="checkbox" name="refund_cost" defaultChecked={settings.data.refund_operating_fee}/>대여자 노쇼 판정 시 운영원가 환불</label></Op></section>;
}
async function Audit({db}:{db:Db}) {
  const {data,error}=await db.from("admin_audit_logs").select("*").order("created_at",{ascending:false}).limit(100);if(error)throw new Error("감사 기록을 조회할 수 없습니다.");
  return <section className={s.panel}><h2>최근 관리자 조치</h2>{!data.length&&<Empty/>}{data.map(v=><details key={v.id}><summary>{new Date(v.created_at).toLocaleString("ko-KR",{timeZone:"Asia/Seoul"})} · {v.action}</summary>
    <p>담당자 {v.actor_id} · 사유 {v.reason}</p><pre className="overflow-auto text-sm">{JSON.stringify({변경전:v.before_data,변경후:v.after_data},null,2)}</pre></details>)}</section>;
}
export default async function Admin({searchParams}:{searchParams:Promise<Query>}) {
  if(!process.env.NEXT_PUBLIC_SUPABASE_URL)notFound();
  const db=await createClient();
  const {data:allowed}=await db.rpc("is_admin"); if(allowed!==true)notFound();
  const {section,q="",notice}=await searchParams;
  const tab:Tab=section&&Object.hasOwn(tabs,section)?section as Tab:"overview";
  const {data:schools,error}=await db.from("universities").select("id,name").order("name");if(error)throw new Error("학교 목록을 불러올 수 없습니다.");
  return <main className={s.shell}><div className={s.heading}><h1>운영 관리</h1><p>책사이 관리자</p></div><nav className={s.nav} aria-label="관리 메뉴">{Object.entries(tabs).map(([k,v])=><Link key={k} aria-current={k===tab?"page":undefined} href={"/admin?section="+k}>{v}</Link>)}{isLocalDemo()&&<Link href="/admin/demo">개발용 테스트</Link>}</nav>
    {notice&&<p role="status" className={s.notice}>{notice==="saved"?"저장했습니다.":"저장하지 못했습니다. 입력값과 권한을 확인해 주세요."}</p>}
    {tab==="overview"&&<Overview db={db}/>} {tab==="members"&&<Members db={db} q={q.slice(0,100)} schools={schools}/>}
    {tab==="books"&&<Books db={db} q={q.slice(0,100)}/>} {tab==="trades"&&<Trades db={db} q={q.slice(0,100)}/>}
    {tab==="ads"&&<Ads db={db} schools={schools}/>} {tab==="settings"&&<Settings db={db} schools={schools}/>} {tab==="audit"&&<Audit db={db}/>}</main>;
}
