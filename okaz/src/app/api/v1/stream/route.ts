import { getActor } from "@/server/auth/session";
import { bus, ensureListener } from "@/server/realtime";

export const dynamic = "force-dynamic";

/** Server-Sent Events: realtime messages, read receipts and notification pings for the signed-in user. */
export async function GET(req: Request) {
  const actor = await getActor();
  if (!actor) return new Response("Unauthorized", { status: 401 });
  await ensureListener();
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const send = (data: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(data)}\n\n`));
      const onEvent = (p: unknown) => send(p);
      bus.on(`user:${actor.id}`, onEvent);
      const ping = setInterval(() => controller.enqueue(enc.encode(`: ping\n\n`)), 25_000);
      send({ kind: "hello" });
      cleanup = () => { clearInterval(ping); bus.off(`user:${actor.id}`, onEvent); };
      req.signal.addEventListener("abort", () => { cleanup(); try { controller.close(); } catch { /* closed */ } });
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" } });
}
