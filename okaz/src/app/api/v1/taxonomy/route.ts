import { api } from "@/server/api";
import { listCategories, listCities } from "@/server/services/taxonomy";
export const dynamic = "force-dynamic";
export async function GET() {
  return api(async (q) => ({ categories: await listCategories(q), cities: await listCities(q) }), { auth: false });
}
