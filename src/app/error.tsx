"use client";
export default function ErrorPage({reset}:{reset:()=>void}){return <section className="home-section" role="alert"><h2>화면을 불러오지 못했어요</h2><p>네트워크 연결을 확인한 뒤 다시 시도해 주세요.</p><button className="primary" onClick={reset}>다시 시도</button></section>}
