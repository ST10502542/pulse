import { Logo } from "@/components/app/logo";
import { ThemeToggle } from "@/components/app/theme-toggle";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {/* ink rail colour in both themes, same tokens as the app rail */}
      <aside className="dark hidden bg-sidebar p-10 text-sidebar-foreground lg:flex lg:flex-col lg:justify-between">
        <Logo />
        <div className="max-w-sm">
          <h2 className="text-2xl leading-tight font-semibold text-sidebar-accent-foreground">
            See what moved. Ask why. Trust the answer.
          </h2>
          <p className="mt-3 text-sm text-sidebar-muted">
            Revenue, MRR, customers and churn in one ledger, with every number traceable to the events behind it.
          </p>
        </div>
        <p className="text-xs text-sidebar-muted">A portfolio project. No payment details needed.</p>
      </aside>
      <div className="flex flex-col">
        <div className="flex items-center justify-between p-4">
          <span className="lg:invisible">
            <Logo />
          </span>
          <ThemeToggle />
        </div>
        <main className="flex flex-1 items-start px-4 pt-8 pb-16 sm:px-10 lg:pt-24">
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>
    </div>
  );
}
