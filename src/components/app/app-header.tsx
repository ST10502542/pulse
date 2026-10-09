import { AskPulse } from "@/components/ask/ask-pulse";
import { HeaderTitle } from "@/components/app/header-title";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { UserMenu } from "@/components/app/user-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";

export function AppHeader({ userName }: { userName: string }) {
  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background px-4 print:hidden">
      <SidebarTrigger aria-label="Toggle sidebar" />
      <Separator orientation="vertical" className="mx-1 my-5" />
      <HeaderTitle />
      <div className="ml-auto flex items-center gap-1">
        <AskPulse />
        <ThemeToggle />
        <UserMenu name={userName} />
      </div>
    </header>
  );
}
