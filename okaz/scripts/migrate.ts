import "dotenv/config";
import { runMigrations } from "./lib/migrator";

const reset = process.argv.includes("--reset");
runMigrations({
  adminUrl: process.env.DATABASE_ADMIN_URL!,
  appRole: new URL(process.env.DATABASE_URL!).username,
  reset,
}).then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
