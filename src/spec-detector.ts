import { minimatch } from "minimatch";
import type { ChangedFile } from "./types.js";

export function detectSpecFiles(changedFiles: ChangedFile[], patterns: string[]): ChangedFile[] {
  return changedFiles.filter((file) =>
    patterns.some((pattern) => minimatch(file.path, pattern, { dot: false }))
  );
}

export function makeSpecKey(sourceRepo: string, prNumber: number, specPath: string): string {
  return `${sourceRepo}#${prNumber}:${specPath}`;
}
