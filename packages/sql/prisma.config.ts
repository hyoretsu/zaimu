import "dotenv/config";
import {
	defineConfig as definePostgresConfig,
	postgres18,
	postgresDriver,
} from "@prisma/orm-postgres/config";
import { definePrismaConfig } from "prisma/config";

export default definePrismaConfig({
	orm: definePostgresConfig({
		contract: {
			path: "./src/prisma/contract.prisma",
			requiredCapabilities: [...postgres18, ...postgresDriver],
		},
		db: {
			connection: process.env.DATABASE_URL!,
		},
		migrations: { dir: "./migrations" },
		output: "./out/prisma",
	}),
});
