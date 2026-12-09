import { assistantRoutes } from "./assistant";
import { entryRoutes } from "./entry";
import { extractStatementRoutes } from "./extract-statement";
import { settingsRoutes } from "./settings";
import { tagsRoutes } from "./tags";

/** One file per route group; later phases append their plugin here (no other file in infra changes). */
export const aiRoutes = [settingsRoutes, entryRoutes, tagsRoutes, extractStatementRoutes, assistantRoutes];
