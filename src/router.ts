import { minimatch } from "minimatch";
import type { BotConfig, ResolvedRoute, RouteConfig } from "./types.js";

function toResolved(route: RouteConfig, matchedBy: ResolvedRoute["matchedBy"]): ResolvedRoute {
  return {
    targetRepo: route.targetRepo,
    labels: route.labels ?? [],
    assignees: route.assignees ?? [],
    matchedBy
  };
}

export function resolveRoute(config: BotConfig, sourceRepo: string, specPath: string): ResolvedRoute | null {
  const sourceAndPath = config.routes.find(
    (route) =>
      route.sourceRepo === sourceRepo &&
      route.pathPattern !== undefined &&
      minimatch(specPath, route.pathPattern, { dot: false })
  );

  if (sourceAndPath) {
    return toResolved(sourceAndPath, "source-and-path");
  }

  const sourceDefault = config.routes.find(
    (route) => route.sourceRepo === sourceRepo && route.pathPattern === undefined
  );

  if (sourceDefault) {
    return toResolved(sourceDefault, "source-default");
  }

  const globalDefault = config.routes.find(
    (route) => route.sourceRepo === undefined && route.pathPattern === undefined
  );

  if (globalDefault) {
    return toResolved(globalDefault, "global-default");
  }

  return null;
}
