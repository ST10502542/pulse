"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import { generateReportNow as generateReportNowService } from "@/server/services/reports";

/** `{ id: null, reason }` when there is nothing to report; FORBIDDEN on the demo workspace. */
export const generateReportNow = defineAction(z.object({}), (ctx) => generateReportNowService(ctx, new Date()));
