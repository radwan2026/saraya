import { api, body, must } from "@/server/api";
import { searchProducts, parseFilters, createDraft, saveStep, publish } from "@/server/services/products";
export const dynamic = "force-dynamic";

/** GET ?q&category&city&kind&condition&min&max&sort&page… → paginated active listings. */
export async function GET(req: Request) {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  return api((q) => searchProducts(q, parseFilters(sp)), { auth: false });
}

/**
 * POST — create a listing. Body: { step1: {...}, step2?: {...}, step3?: {...}, step4?: {...}, publish?: boolean }
 * Fields per step match the web wizard (see docs/API.md). Images are uploaded via the web UI for now.
 */
export async function POST(req: Request) {
  const b = await body(req);
  return api(async (q, a) => {
    const actor = must(a);
    const id = await createDraft(q, actor, b.step1 ?? {});
    for (const step of [2, 3, 4] as const) if (b[`step${step}`]) await saveStep(q, actor, id, step, b[`step${step}`]);
    if (b.publish) await publish(q, actor, id);
    return { id };
  }, { status: 201 });
}
