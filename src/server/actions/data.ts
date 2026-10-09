"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import { loadDemoData as loadDemoDataService } from "@/server/services/data";

export const loadDemoData = defineAction(z.object({}), (ctx) => loadDemoDataService(ctx, new Date()));
