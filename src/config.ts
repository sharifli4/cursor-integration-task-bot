import { readFile } from "node:fs/promises";
import YAML from "yaml";
import { z } from "zod";
import type { BotConfig } from "./types.js";

const routeSchema = z.object({
  sourceRepo: z.string().min(1).optional(),
  pathPattern: z.string().min(1).optional(),
  targetRepo: z.string().min(1),
  labels: z.array(z.string().min(1)).default([]),
  assignees: z.array(z.string().min(1)).default([])
}).strict();

const configSchema = z.object({
  watchedRepos: z.array(z.string().min(1)).min(1),
  specPatterns: z.array(z.string().min(1)).min(1),
  routes: z.array(routeSchema).min(1)
}).strict();

export function loadConfigFromString(source: string): BotConfig {
  const parsed = YAML.parse(source);
  return configSchema.parse(parsed);
}

export async function loadConfig(path: string): Promise<BotConfig> {
  const source = await readFile(path, "utf8");
  return loadConfigFromString(source);
}
