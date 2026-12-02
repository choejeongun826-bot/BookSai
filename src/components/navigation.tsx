"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Compass, CirclePlus, Repeat2, UserRound, House, Bell } from "lucide-react";
const routes = [
  {href:"/", name:"홈", icon:House}, {href:"/books",name:"교재 찾기",icon:Compass},
  {href:"/books/new",name:"교재 등록",icon:CirclePlus},{href:"/trades",name:"내 거래",icon:Repeat2},
  {href:"/me",name:"마이",icon:UserRound}
];
export function Navigation() {
  const path = usePathname();
  const current = routes.filter(r => path === r.href || (r.href !== "/" && path.startsWith(r.href+"/"))).at(-1);
  return <><header className="top"><div className="top-inner"><Link className="brand" href="/"><BookOpen strokeWidth={2.4}/>책사이</Link>
    <nav className="desktop-nav" aria-label="주 메뉴">{routes.slice(0,4).map(({href,name})=><Link key={href} aria-current={current?.href===href?"page":undefined} href={href}>{name}</Link>)}</nav>
    <div className="top-tools"><Link aria-label="알림" href="/notifications"><Bell size={20}/></Link><Link aria-label="마이페이지" href="/me"><UserRound size={20}/></Link></div></div></header>
    <nav className="mobile-nav" aria-label="모바일 메뉴">{routes.map(({href,name,icon:Icon})=><Link key={href} aria-current={current?.href===href?"page":undefined} href={href}><Icon size={21}/>{name}</Link>)}</nav></>;
}
