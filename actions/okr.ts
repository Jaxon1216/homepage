"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import * as service from "@/lib/services/okr";
import {
  id, cycleInput, editCycleInput, objectiveInput, keyResultInput, editKeyResultInput, checkInInput,
  reviewInput, createOkrInput, editStandaloneInput,
} from "@/lib/validations/okr";
import type { AdminResult } from "@/components/admin/ActionForm";

type Op = "createCycle" | "editCycle" | "cycleStatus" | "objective" | "addKr" | "editKr" | "checkIn" | "review"
  | "createOkr" | "editStandalone";

export async function mutateOkr(operation: Op, _state: AdminResult, formData: FormData): Promise<AdminResult> {
  const admin = await getAdmin();
  if (!admin) return { ok: false, message: "请重新登录。" };
  const data = Object.fromEntries(formData);
  try {
    let target: { cycleId: string | null; objectiveId?: string };
    switch (operation) {
      case "createOkr":
        target = await service.createStandalone(admin.id, createOkrInput.parse(data));
        break;
      case "editStandalone":
        target = await service.editStandalone(admin.id, id.parse(data.objectiveId), editStandaloneInput.parse(data));
        break;
      case "createCycle":
        target = { cycleId: await service.createCycle(admin.id, cycleInput.parse(data)) };
        break;
      case "editCycle": {
        const cycleId = id.parse(data.cycleId);
        await service.editCycle(admin.id, cycleId, editCycleInput.parse(data));
        target = { cycleId };
        break;
      }
      case "cycleStatus": {
        const cycleId = id.parse(data.cycleId);
        await service.setCycleStatus(admin.id, cycleId, z.enum(["active", "closed", "archived"]).parse(data.status));
        target = { cycleId };
        break;
      }
      case "objective":
        target = await service.saveObjective(admin.id, objectiveInput.parse(data), data.objectiveId ? id.parse(data.objectiveId) : undefined);
        break;
      case "addKr":
        target = await service.addKeyResult(admin.id, keyResultInput.parse(data));
        break;
      case "editKr":
        target = await service.editKeyResult(admin.id, id.parse(data.keyResultId), editKeyResultInput.parse(data), data.archived === "on");
        break;
      case "checkIn":
        target = await service.recordCheckIn(admin.id, checkInInput.parse(data));
        break;
      case "review":
        target = { cycleId: await service.saveReview(admin.id, reviewInput.parse(data)) };
        break;
      default:
        return { ok: false, message: "未知操作。" };
    }
    revalidatePath("/admin/okr");
    if (target.cycleId) revalidatePath(`/admin/okr/${target.cycleId}`);
    if (target.objectiveId) revalidatePath(`/admin/okr/objectives/${target.objectiveId}`);
    if (operation === "editCycle" || operation === "cycleStatus") revalidatePath("/admin/okr/objectives/[objectiveId]", "page");
    return { ok: true, message: "已保存。" };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, message: error.issues[0].message };
    if (error instanceof service.OkrError) return { ok: false, message: error.message };
    return { ok: false, message: "操作失败，请检查输入或数据库连接。" };
  }
}
