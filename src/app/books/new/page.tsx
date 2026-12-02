import { CatalogForm } from '@/components/catalog-form';
import { student } from '@/lib/catalog-server';
import '../catalog.css';
export default async function NewBook(){
  const {db,user,campus}=await student();
  const [locations,profile]=await Promise.all([db.from('campus_locations').select('id,name').eq('university_id',campus).order('name'),db.from('profiles').select('department').eq('id',user.id).single()]);
  if(locations.error||profile.error)throw new Error('교재 등록 정보를 불러오지 못했습니다.');
  return <section className="mx-auto max-w-2xl"><h1 className="mb-5 text-3xl font-bold">교재 등록</h1>
    {locations.data.length?<CatalogForm locations={locations.data} department={profile.data.department}/>:<p className="empty-panel">학교의 인계 장소를 준비 중입니다.</p>}</section>;
}
