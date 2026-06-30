import { minimatch } from "minimatch";
import type { ChangedFile } from "./types.js";

function matchesSpecPattern(path: string, patterns: string[]): boolean {
  return patterns.some((pattern) => minimatch(path, pattern, { dot: false }));
}

export function detectSpecFiles(changedFiles: ChangedFile[], patterns: string[]): ChangedFile[] {
  return changedFiles.flatMap((file) => {
    if (file.status !== "renamed") {
      return matchesSpecPattern(file.path, patterns) ? [file] : [];
    }

    const specFiles: ChangedFile[] = [];

    if (file.previousPath && matchesSpecPattern(file.previousPath, patterns)) {
      specFiles.push({ path: file.previousPath, status: "removed" });
    }

    if (matchesSpecPattern(file.path, patterns)) {
      specFiles.push(file);
    }

    return specFiles;
  });
}

export function makeSpecKey(sourceRepo: string, prNumber: number, specPath: string): string {
  return `${sourceRepo}#${prNumber}:${specPath}`;
}
