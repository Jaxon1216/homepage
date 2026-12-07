import { requireAdmin } from "@/lib/auth";
import PostEditor from "@/components/admin/PostEditor";
import { localDate } from "@/lib/cms/okr";

export default async function NewPost() {
  await requireAdmin();
  return <PostEditor initial={{slug:"",version:0,title:"",date:localDate(),description:"",tags:[],content:""}} published={false} revisions={[]} />;
}
