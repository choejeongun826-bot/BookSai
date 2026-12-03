import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const base = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
if(base.protocol!=="http:" || !["localhost","127.0.0.1","[::1]"].includes(base.hostname) || base.port!=="55321" || base.username || base.password || base.pathname!=="/"){
  throw Error("책사이 로컬 Supabase(포트 55321)에서만 실행할 수 있습니다.");
}
const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(!key)throw Error("로컬 서비스 역할 키를 .env.local에 설정하세요.");
const db=createClient(base.origin,key,{auth:{autoRefreshToken:false,persistSession:false},global:{fetch:(url,init)=>fetch(url,{...init,redirect:"error"})}});
const must=(result)=>{if(result.error)throw Error(result.error.message);return result.data;};
must(await db.rpc("prepare_local_demo"));
const envFile=new URL("../.env.test.local",import.meta.url);
let password;
try {
  password=(await readFile(envFile,"utf8")).match(/^BOOKSAI_TEST_PASSWORD=([A-Za-z0-9_-]{24,})$/m)?.[1];
  if(!password)throw Error("기존 .env.test.local의 BOOKSAI_TEST_PASSWORD를 확인하세요.");
} catch(error){
  if(error.code!=="ENOENT")throw error;
  password=randomBytes(24).toString("base64url");
  await writeFile(envFile,"BOOKSAI_TEST_PASSWORD="+password+"\n",{mode:0o600,flag:"wx"});
}
const accounts=[
 ["owner@booksai.test","서가 주인","경영학과"],["borrower@booksai.test","캠퍼스 독자","컴퓨터공학부"],
 ["extra@booksai.test","다음 독자","간호학과"],["outsider@other-booksai.test","이웃 학교","생명과학과"],
 ["admin@booksai.test","시범 운영자","운영팀"]
];
const existing=new Map();
for(let page=1;;page++){
 const {users}=must(await db.auth.admin.listUsers({page,perPage:200}));
 for(const user of users)existing.set(user.email,user);
 if(users.length<200)break;
}
for(const [email,nickname,department] of accounts){
 const user=existing.get(email);
 if(user && user.app_metadata.booksai_fixture!=="1")throw Error("동일 이메일의 기존 비시연 계정이 있습니다.");
 const values={password,email_confirm:true,user_metadata:{nickname,department,terms:true},app_metadata:{booksai_fixture:"1"}};
 const result=user?await db.auth.admin.updateUserById(user.id,values):await db.auth.admin.createUser({email,...values});
 existing.set(email,must(result).user);
}
const owner=existing.get(accounts[0][0]).id;
for(let n=1;n<=36;n++){
 const listingId="20000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const idx=(((n-1)%32)%8)+1;
 const cover=await readFile(new URL("./demo-covers/"+idx+".png",import.meta.url));
 must(await db.storage.from("book-photos").upload(owner+"/"+listingId+".png",cover,{upsert:true,contentType:"image/png"}));
}
must(await db.rpc("load_local_books"));
process.stdout.write("가상 사용자 5명, 서지 32종, 매물 36권, 거래 예시 4건을 준비했습니다. 비밀번호 위치: .env.test.local\n");
