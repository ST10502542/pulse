import { AppHeader } from "@/components/app/app-header";
import { AppSidebar } from "@/components/app/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { requirePageCtx } from "@/server/context";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const ctx = await requirePageCtx();
  return (
    <SidebarProvider>
      <a
        href="#content"
        className="sr-only z-50 rounded-lg bg-card text-body-sm font-medium text-foreground shadow-pop focus:not-sr-only focus:px-3 focus:py-2 focus:fixed focus:top-3 focus:left-3 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        Skip to content
      </a>
      <AppSidebar />
      <SidebarInset>
        <AppHeader userName={ctx.userName} />
        <main id="content" tabIndex={-1} className="mx-auto outline-none w-full max-w-360 flex-1 space-y-8 p-4 md:p-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
