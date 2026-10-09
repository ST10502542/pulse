"use server";

import { z } from "zod";
import { defineAction } from "@/server/action";
import { ask as askService } from "@/server/services/ask";

// Length is validated in the service so the custom message reaches the client.
export const ask = defineAction(z.object({ question: z.string() }), (ctx, i) => askService(ctx, i.question, new Date()));
