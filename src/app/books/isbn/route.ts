import {NextRequest,NextResponse} from 'next/server';
import {student} from '@/lib/catalog-server';
import {isbn13} from '@/lib/catalog';
import {z} from 'zod';

export async function GET(request:NextRequest) {
  const isbn=isbn13(request.nextUrl.searchParams.get('isbn')||'');
  if(!isbn) return NextResponse.json({message:'유효한 ISBN-13을 입력해 주세요.'},{status:400});
  const {db}=await student();
  const result=await db.from('books').select('id,title,author,publisher,edition').eq('isbn',isbn).maybeSingle();
  if(result.error) return NextResponse.json({message:'교재 조회에 실패했습니다.'},{status:503});
  if(result.data) {
    const quote=await db.rpc('quote_book',{target:result.data.id});
    if(quote.error) return NextResponse.json({message:'가격 조회에 실패했습니다.'},{status:503});
    return NextResponse.json({book:result.data,quote:quote.data});
  }
  const key=process.env.NL_ISBN_API_KEY;
  if(key) {
    const url=new URL('https://www.nl.go.kr/seoji/SearchApi.do');
    url.search=new URLSearchParams({cert_key:key,result_style:'json',page_no:'1',page_size:'5',isbn,ebook_yn:'N'}).toString();
    try {
      const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(4500)});
      const schema=z.object({docs:z.array(z.object({EA_ISBN:z.string(),TITLE:z.string(),AUTHOR:z.string(),PUBLISHER:z.string(),EDITION_STMT:z.string().optional()}))});
      const parsed=response.ok?schema.safeParse(await response.json()):null;
      const item=parsed?.success?parsed.data.docs.find(d=>isbn13(d.EA_ISBN)===isbn):null;
      if(item) return NextResponse.json({book:{title:item.TITLE,author:item.AUTHOR,publisher:item.PUBLISHER,edition:item.EDITION_STMT||''}});
    } catch { return NextResponse.json({message:'외부 서지정보 조회가 지연되고 있습니다. 교재 정보를 직접 입력해 주세요.'}); }
  }
  return NextResponse.json({message:'등록된 서지정보가 없습니다. 책에 적힌 정보를 입력해 주세요.'});
}
