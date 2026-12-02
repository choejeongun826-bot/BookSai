import { Search, MapPin } from "lucide-react";
export function HomeHero({school="삼육대학교"}:{school?:string}) {return <section className="home-hero">
  <div className="hero-copy"><span className="campus"><MapPin size={15}/>{school} 캠퍼스</span><h1>이번 학기 교재,<br/>교내에서 빌려요.</h1>
  <p>같은 학교 학생과 나누는 한 학기 교재 대여</p>
  <form action="/books" className="home-search"><Search size={21}/><input name="q" aria-label="교재 검색" placeholder="교재명, 과목 또는 ISBN"/><button>검색</button></form></div>
  <div className="book-art" aria-hidden="true"><div className="book-spine mint"><i>BookSai</i><b>경제학 원론</b></div><div className="book-spine cream"><i>EDITION</i><b>디자인의 이해</b></div><div className="book-spine coral"><i>SCIENCE</i><b>일반생물학</b></div><div className="book-spine blue"><i>CAMPUS</i><b>대학 글쓰기</b></div></div></section>;}
