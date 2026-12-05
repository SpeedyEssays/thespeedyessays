import app from "@tanstack/react-start/server-entry";
import { withWorkerDatabase } from "../db";
import {
  importWriterWorkerGmail,
  type WriterMailEnvironment,
} from "../src/lib/writer-gmail.server";

export default {
  scheduled(_event: unknown, env: WriterMailEnvironment) {
    return importWriterWorkerGmail(env);
  },
  fetch(request: Request, env: { DATABASE_URL?: string }) {
    return withWorkerDatabase(env.DATABASE_URL, async () => app.fetch(request));
  },
};
