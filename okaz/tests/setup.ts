/**
 * Runs before every test file (before app modules are imported):
 * points all DB URLs at the dedicated test database so tests never touch dev data.
 */
import "dotenv/config";

const testDb = process.env.TEST_DATABASE_NAME || "okaz_test";
for (const key of ["DATABASE_URL", "DATABASE_ADMIN_URL"] as const) {
  const v = process.env[key];
  if (!v) throw new Error(`${key} is required for tests (see .env.example)`);
  const u = new URL(v);
  u.pathname = `/${testDb}`;
  process.env[key] = u.toString();
}
process.env.ALLOW_DEMO_SEED = "true";
process.env.OTP_PROVIDER = "console";
process.env.SESSION_SECRET ||= "test-secret-test-secret-test-secret-123";
