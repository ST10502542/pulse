"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import { updateTimezone as updateTimezoneService } from "@/server/services/settings";

export const updateTimezone = defineAction(z.object({ timezone: z.string().max(64) }), (ctx, { timezone }) =>
  updateTimezoneService(ctx, timezone),
);
