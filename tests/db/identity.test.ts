import {test,expect} from "vitest";
import {openTestDatabase,asStudent} from "./harness";
test("재학생 이메일 확인과 약관 동의 후 학교 권한을 부여한다",async()=>{
  const db=await openTestDatabase("00101_identity.sql"), student=crypto.randomUUID();
  try{
    await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)",[student,"reader@syuin.ac.kr",{terms:true,role:"admin"}]);
    await asStudent(db,student);
    expect((await db.query("select current_university() is null as waiting,is_admin() as admin")).rows).toEqual([{waiting:true,admin:false}]);
    await db.exec("reset role");
    await db.query("update auth.users set email_confirmed_at=now() where id=$1",[student]);
    await asStudent(db,student);
    expect((await db.query("select current_university() as id")).rows).toEqual([{id:"00000000-0000-4000-8000-000000000001"}]);
    await expect(db.query("insert into user_roles(user_id,role) values($1,'admin')",[student])).rejects.toThrow();
  }finally{await db.close();}
});
