import app from "@tanstack/react-start/server-entry";
import { withWorkerDatabase } from "../db";

export default {
  fetch(request: Request, env: { DATABASE_URL?: string }) {
    return withWorkerDatabase(env.DATABASE_URL, async () => app.fetch(request));
  },
};
