import { authSecondaryStorage } from "./modules/auth/secondary-storage";
import { startComparisonStandby } from "./modules/dashboard/infra/workers/comparison-standby";
import { server } from "./server";
import { distributedCache } from "./shared/infra/cache/runtime";
import { app } from "./shared/infra/elysia";

// Open Redis before the first request: connecting inside the 100 ms request budget fails the first login.
void Promise.allSettled([authSecondaryStorage.connect(), distributedCache.connect()]);
server.listen(process.env.PORT || 3333);
// Pre-load the comparison worker after the port is open so API boot does not wait on its module imports.
void startComparisonStandby();
console.log(`Zaimu API running at ${app.server?.hostname}:${app.server?.port}`);
