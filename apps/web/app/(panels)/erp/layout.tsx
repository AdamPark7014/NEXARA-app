"use client";

import AppShell from "@/components/app-shell/AppShell";
import GrabacionProvider from "@/components/reuniones/GrabacionProvider";
import LlamadasProvider from "@/components/llamadas/LlamadasProvider";
import FichaPersonaProvider from "@/components/persona/FichaPersona";
import { ToastViewport } from "@/components/Toast";
import { resolveShellPanelFromPath } from "@/lib/cross-panel-handoff";
import { usePathname } from "next/navigation";

export default function ErpLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (pathname && (pathname.includes("/login") || pathname.includes("/auth"))) {
    return <>{children}</>;
  }

  const shellPanel = resolveShellPanelFromPath(pathname);

  return (
    <GrabacionProvider>
      <LlamadasProvider>
        <FichaPersonaProvider>
          <ToastViewport />
          <AppShell panel={shellPanel}>{children}</AppShell>
        </FichaPersonaProvider>
      </LlamadasProvider>
    </GrabacionProvider>
  );
}
