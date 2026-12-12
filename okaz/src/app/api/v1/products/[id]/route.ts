import { api } from "@/server/api";
import { getProduct } from "@/server/services/products";
import { matchesForProduct } from "@/server/services/circles";
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return api(async (q, a) => ({ product: await getProduct(q, id, a), matches: await matchesForProduct(q, id) }), { auth: false });
}
