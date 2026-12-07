import { requireAdmin } from "@/lib/auth";
import { getAdminSections } from "@/lib/services/site-content";
import { SiteContentEditor } from "@/components/admin/SiteContentEditor";
export default async function ContentAdmin(){await requireAdmin();return <SiteContentEditor {...await getAdminSections()}/>;}
