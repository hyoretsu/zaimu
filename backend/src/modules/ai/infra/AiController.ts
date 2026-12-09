import Elysia from "elysia";
import { aiRoutes } from "./routes";

export const AiController = new Elysia({ prefix: "/ai" }).use(aiRoutes);
