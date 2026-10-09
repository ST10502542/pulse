import { PageHeader } from "@/components/app/page-header";
import { TimezoneForm } from "@/components/settings/timezone-form";
import { requirePageCtx } from "@/server/context";
import { IANA_ZONES } from "@/server/domain/dates";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const ctx = await requirePageCtx();
  return (
    <>
      <PageHeader title="Settings" description={ctx.workspaceName} />
      <section aria-labelledby="tz-title" className="surface max-w-2xl p-4 md:p-5">
        <h2 id="tz-title" className="mb-4 text-base font-semibold">Workspace time zone</h2>
        <TimezoneForm current={ctx.timezone} zones={[...IANA_ZONES].sort()} disabled={ctx.isDemo} />
      </section>
    </>
  );
}
