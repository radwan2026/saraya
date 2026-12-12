import { api, body, must } from "@/server/api";
import { createOffer, listOffers } from "@/server/services/offers";
export const dynamic = "force-dynamic";
/** GET ?box=received|sent|negotiating|all */
export async function GET(req: Request) {
  const box = new URL(req.url).searchParams.get("box");
  return api((q, a) => listOffers(q, must(a), (["received", "sent", "negotiating"].includes(box ?? "") ? box : "all") as "all"));
}
/** POST { productId, offeredProductIds[], cashDifference?, cashDirection?, message? } */
export async function POST(req: Request) {
  const b = await body(req);
  return api(async (q, a) => ({ id: await createOffer(q, must(a), b) }), { status: 201 });
}
