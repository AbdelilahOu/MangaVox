import type { Session } from "@MangaVox/auth";
import type { Database } from "@MangaVox/db";

export type Context = {
  session: Session | null;
  db: Database;
};
