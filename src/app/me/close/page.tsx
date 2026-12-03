import Link from 'next/link';
import {redirect} from 'next/navigation';
import {createClient} from '@/lib/supabase/server';
import {configured} from '@/lib/supabase/config';
import {closeAccount} from '../actions';

export default async function Close({searchParams}:{searchParams:Promise<{notice?:string}>}) {
  if(!configured)redirect('/auth');const db=await createClient();
  if(!(await db.auth.getUser()).data.user)redirect('/auth');
  const [blocker,{notice}]=await Promise.all([db.rpc('my_closure_blocker'),searchParams]);
  if(blocker.error)throw Error('탈퇴 가능 여부를 확인하지 못했습니다.');
  const messages:Record<string,string>={password:'현재 비밀번호를 확인해 주세요.',confirm:'안내 확인이 필요합니다.',blocked:'거래 및 운영 처리 상태를 확인해 주세요.',retry:'탈퇴를 마치지 못했습니다. 거래 상태를 확인하고 다시 시도해 주세요.',unavailable:'계정 관리 서비스 연결이 필요합니다. 고객지원에 문의해 주세요.'};
  return <article className="legal"><h1>회원탈퇴</h1><p>탈퇴하면 로그인할 수 없고 내 교재는 검색에서 숨겨집니다. 프로필을 익명화하고 찜, 알림 설정과 고객지원 문의를 삭제합니다. 거래·결제·분쟁 기록에는 계정 식별자가 남습니다.</p>
  {notice&&<p role="alert">{messages[notice]}</p>}{blocker.data?<p role="status">{String(blocker.data)}</p>:<form className="form-stack" action={closeAccount}><label>현재 비밀번호<input name="password" type="password" autoComplete="current-password" maxLength={128} required/></label><label><input name="confirm" type="checkbox" required/> 탈퇴 후 계정을 복구할 수 없음을 확인했습니다.</label><button className="primary">회원탈퇴 확정</button></form>}
  <Link href="/me">마이로 돌아가기</Link><br/><Link href="/me/support">고객지원</Link></article>;
}
