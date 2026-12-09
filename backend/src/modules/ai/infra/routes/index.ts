import { entryRoutes } from "./entry";
import { settingsRoutes } from "./settings";

/** One file per route group; later phases append their plugin here (no other file in infra changes). */
export const aiRoutes = [settingsRoutes, entryRoutes];
