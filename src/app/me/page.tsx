import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { configured } from '@/lib/supabase/config';
import { logout } from '@/app/auth/actions';
import { editProfile } from './actions';
import { won } from '@/lib/catalog';
import { AppInstallControl } from '@/components/app-install';

type Finance={mock:boolean;savings:number;rental_earnings:number;awaiting:number;paid:number};
const warningKind:Record<string,string>={owner_no_show:'첫 인계 불참',return_no_show:'반납 약속 불참'};
export default async function Account({searchParams}:{searchParams:Promise<{notice?:string}>}){
  const db=configured?await createClient():null;
  const user=db?(await db.auth.getUser()).data.user:null;
  if(!db||!user)return <section className="legal"><h1>마이페이지</h1><p>학교 계정으로 로그인하면 등록한 교재와 거래 내역을 확인할 수 있어요.</p><Link className="primary" href="/auth">로그인</Link><AppInstallControl/></section>;
  const [profile,campus,admin,listings,favorites,ledger,warnings,restriction,{notice}]=await Promise.all([
    db.from('profiles').select('nickname,department,universities(name)').eq('id',user.id).single(),db.rpc('current_university'),db.rpc('is_admin'),
    db.from('catalog').select('id,title').eq('owner_id',user.id).order('created_at',{ascending:false}).limit(5),
    db.from('favorites').select('listing_id').eq('user_id',user.id).order('created_at',{ascending:false}).limit(5),db.rpc('my_finances'),
    db.from('penalties').select('kind,transaction_id,created_at').eq('user_id',user.id).order('created_at',{ascending:false}),
    db.from('listing_restrictions').select('reason').eq('user_id',user.id).maybeSingle(),searchParams
  ]);
  if(profile.error||campus.error||admin.error||listings.error||favorites.error||ledger.error||warnings.error||restriction.error)throw Error('내 계정 정보를 불러오지 못했습니다.');
  const ids=favorites.data.map(f=>f.listing_id);
  const saved=ids.length?await db.from('catalog').select('id,title').in('id',ids):{data:[],error:null};
  if(saved.error)throw Error('찜 목록을 불러오지 못했습니다.');
  const titles=new Map(saved.data.map(b=>[b.id,b.title]));
  const school=(profile.data.universities as unknown as {name:string}|null)?.name||'미등록 학교';
  const totals=ledger.data as Finance[];
  return <section className="home-section"><h1 className="text-3xl font-bold">{profile.data.nickname}님의 마이페이지</h1>
    <p>{school} · {profile.data.department} · {campus.data?'학교 인증 완료':'학교 인증 대기'}</p>
    {notice&&<p role="status">{notice==='saved'?'프로필을 저장했습니다.':'프로필을 저장하지 못했습니다.'}</p>}
    <div className="account-grid"><section><h2>내 프로필</h2><form className="form-stack" action={editProfile}>
      <label>닉네임<input name="nickname" defaultValue={profile.data.nickname} maxLength={32} required/></label>
      <label>학과<input name="department" defaultValue={profile.data.department} maxLength={80} required/></label><button className="primary">프로필 저장</button></form></section>
    <section><h2>내 등록 교재</h2>{!listings.data.length&&<p>아직 등록한 교재가 없습니다.</p>}{listings.data.map(b=><Link href={'/books/'+b.id} key={b.id}>{b.title}</Link>)}<Link href="/books?mine=1">전체 보기</Link><Link href="/books/new">교재 등록</Link></section>
    <section><h2>찜한 교재</h2>{!titles.size&&<p>표시할 찜한 교재가 없습니다.</p>}{ids.filter(id=>titles.has(id)).map(id=><Link key={id} href={'/books/'+id}>{titles.get(id)}</Link>)}<Link href="/books?favorites=1">찜 목록 전체 보기</Link></section>
    {totals.map(row=><section key={String(row.mock)}><h2>{row.mock?'모의 거래':'실제 거래'} 내역</h2>
    <dl className="detail-spec"><dt>교재비 절약액</dt><dd>{won(row.savings)}</dd><dt>누적 대여 수익</dt><dd>{won(row.rental_earnings)}</dd><dt>정산 예정</dt><dd>{won(row.awaiting)}</dd><dt>정산 완료</dt><dd>{won(row.paid)}</dd></dl>
    <p>절약액은 정상 반납 완료 건의 중고 기준가격과 대여 총액 차이입니다.</p><Link href="/trades">빌린 교재와 빌려준 교재</Link></section>)}
    <section><h2>경고 및 이용 제한</h2>{restriction.data&&<p>신규 등록 제한 · {restriction.data.reason}</p>}
    {warnings.data.filter(w=>w.kind==='owner_no_show').length>=2&&<p>첫 인계 불참 누적으로 신규 등록이 제한됩니다.</p>}
    {!warnings.data.length&&!restriction.data&&<p>현재 적용된 조치가 없습니다.</p>}{warnings.data.map(w=><Link key={w.transaction_id+w.created_at} href={'/trades/'+w.transaction_id}>{warningKind[w.kind]||w.kind} · 거래 확인</Link>)}</section>
    <AppInstallControl/>
    <section><h2>계정 및 고객지원</h2><Link href="/notifications">알림 및 설정</Link><Link href="/me/support">문의 및 답변</Link><Link href="/me/survey">이용 후 설문</Link><Link href="/terms">이용약관</Link><Link href="/privacy">개인정보처리방침</Link>
    {admin.data&&<Link href="/admin">관리자 페이지</Link>}<Link href="/me/close">회원탈퇴</Link><form action={logout}><button className="primary">로그아웃</button></form></section></div></section>;
}
