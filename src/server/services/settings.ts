import { setWorkspaceTimezone } from "@/server/db/identity";
import { isIanaTimeZone } from "@/server/domain/dates";
import { forbidden, validation } from "@/server/errors";
import type { Ctx } from "@/server/context";

/** Only "today" depends on the zone (todayIn); stored event dates are local calendar dates and are not touched. */
export function updateTimezone(ctx: Ctx, timezone: string) {
  if (ctx.isDemo) throw forbidden();
  if (!isIanaTimeZone(timezone)) throw validation({ timezone: ["Choose a time zone from the list."] });
  setWorkspaceTimezone(ctx.workspaceId, timezone);
  return { timezone };
}
