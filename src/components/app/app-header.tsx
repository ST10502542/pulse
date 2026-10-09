import { AskPulse } from "@/components/ask/ask-pulse";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { UserMenu } from "@/components/app/user-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function AppHeader({ userName, page = "Dashboard" }: { userName: string; page?: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4 print:hidden">
      <SidebarTrigger aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mx-1 my-5" />
      <span className="min-w-0 truncate text-sm font-medium" title={page}>
        {page}
      </span>
      <div className="ml-auto flex items-center gap-1">
        <AskPulse />
        <ThemeToggle />
        <UserMenu name={userName} />
      </div>
    </header>
  );
}
