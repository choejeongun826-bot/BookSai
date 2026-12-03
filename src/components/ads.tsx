import { createClient } from "@/lib/supabase/server";
import { AdBanner } from "./ads-banner";

type Placement = "home" | "benefits" | "search";

export async function CampusAds({ placement }: { placement: Placement }) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const db = await createClient();
  const { data } = await db.rpc("active_campus_ads", { p_placement: placement });
  return (data as { id: string; image_path: string; title: string; target_url: string }[] | null)?.map(ad => (
    <AdBanner key={ad.id} id={ad.id} image={db.storage.from("campus-ads").getPublicUrl(ad.image_path).data.publicUrl}
      title={ad.title} href={ad.target_url} />
  ));
}
