"use server";
import { act, str } from "@/server/web";
import { openConversation, sendMessage, blockUser, unblockUser, markRead, deleteMessage } from "@/server/services/messages";
import { markNotificationsRead } from "@/server/services/notifications";
import { storeImage } from "@/server/integrations/images";
import type { ActionState } from "@/components/ui/client";

export async function startChatAction(form: FormData) {
  await act((q, a) => openConversation(q, a, {
    withUserId: str(form, "userId"), productId: str(form, "productId") || null, transactionId: str(form, "transactionId") || null,
  }), { redirectTo: (id) => `/messages/${id}` });
}

export async function sendMessageAction(_: ActionState, form: FormData): Promise<ActionState> {
  const cid = str(form, "conversationId");
  const file = form.get("image");
  return act(async (q, a) => {
    const img = file instanceof File && file.size > 0 ? (await storeImage(file, "messages")).url : null;
    await sendMessage(q, a, cid, str(form, "body"), img);
  });
}

export async function markReadAction(conversationId: string) {
  await act((q, a) => markRead(q, a, conversationId));
}

export async function deleteMessageAction(form: FormData) {
  await act((q, a) => deleteMessage(q, a, str(form, "messageId")));
}

export async function blockAction(form: FormData) {
  const block = str(form, "block") === "1";
  await act((q, a) => (block ? blockUser(q, a, str(form, "userId")) : unblockUser(q, a, str(form, "userId"))), {
    success: block ? "تم حظر المستخدم. لن يتمكن من مراسلتك أو تقديم عروض لك." : "تم إلغاء الحظر",
    revalidate: [str(form, "back") || "/messages"],
  });
}

export async function readNotificationsAction(form: FormData) {
  await act((q, a) => markNotificationsRead(q, a.id, str(form, "id") || undefined), { revalidate: ["/notifications"] });
}
