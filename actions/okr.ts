"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import * as service from "@/lib/services/okr";
import { id,cycleInput,editCycleInput,objectiveInput,keyResultInput,editKeyResultInput,checkInInput,reviewInput } from "@/lib/validations/okr";
import type { AdminResult } from "@/components/admin/ActionForm";
type Op = "createCycle"|"editCycle"|"cycleStatus"|"objective"|"addKr"|"editKr"|"checkIn"|"review";

export async function mutateOkr(operation:Op,_state:AdminResult,formData:FormData):Promise<AdminResult>{
  const admin=await getAdmin();
  if(!admin)return {ok:false,message:"请重新登录。"};
  const data=Object.fromEntries(formData);
  try{
    let cycleId:string;
    switch(operation){
      case "createCycle":cycleId=await service.createCycle(admin.id,cycleInput.parse(data));break;
      case "editCycle":cycleId=id.parse(data.cycleId);await service.editCycle(admin.id,cycleId,editCycleInput.parse(data));break;
      case "cycleStatus":cycleId=id.parse(data.cycleId);await service.setCycleStatus(admin.id,cycleId,z.enum(["active","closed","archived"]).parse(data.status));break;
      case "objective":cycleId=await service.saveObjective(admin.id,objectiveInput.parse(data),data.objectiveId?id.parse(data.objectiveId):undefined);break;
      case "addKr":cycleId=await service.addKeyResult(admin.id,keyResultInput.parse(data));break;
      case "editKr":cycleId=await service.editKeyResult(admin.id,id.parse(data.keyResultId),editKeyResultInput.parse(data),data.archived==="on");break;
      case "checkIn":cycleId=await service.recordCheckIn(admin.id,checkInInput.parse(data));break;
      case "review":cycleId=await service.saveReview(admin.id,reviewInput.parse(data));break;
      default:return {ok:false,message:"未知操作。"};
    }
    revalidatePath("/admin/okr");revalidatePath("/admin/okr/"+cycleId);
    return {ok:true,message:"已保存。"};
  }catch(error){
    if(error instanceof z.ZodError)return {ok:false,message:error.issues[0].message};
    if(error instanceof service.OkrError)return {ok:false,message:error.message};
    return {ok:false,message:"操作失败，请检查输入或数据库连接。"};
  }
}
