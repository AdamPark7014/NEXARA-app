import { redirect } from "next/navigation";
import { CORE_HOME_PATH } from "@/lib/core-surface";

export default function ErpHome() {
  redirect(CORE_HOME_PATH);
}
