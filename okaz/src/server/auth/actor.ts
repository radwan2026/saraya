import type { Ctx, Q } from "../db";
import { forbidden, unauthorized, AppError } from "../errors";

export type Actor = {
  id: string;
  phone: string;
  displayName: string;
  avatarUrl: string | null;
  accountType: "individual" | "merchant" | "business";
  status: "active" | "suspended" | "banned";
  phoneVerified: boolean;
  isDemo: boolean;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
};

export const ctxOf = (a: Actor | null): Ctx => ({ userId: a?.id ?? null, staff: a?.isStaff ?? false });

export async function loadActor(q: Q, userId: string): Promise<Actor | null> {
  const u = await q.one<{
    id: string; phone: string; account_type: Actor["accountType"]; status: Actor["status"];
    phone_verified_at: Date | null; is_demo: boolean; display_name: string; avatar_url: string | null;
    roles: string[] | null; permissions: string[] | null; is_staff: boolean;
  }>(
    `select u.id, u.phone, u.account_type, u.status, u.phone_verified_at, u.is_demo,
            p.display_name, p.avatar_url,
            array(select r.code from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id) as roles,
            array(select distinct pm.code from user_roles ur join role_permissions rp on rp.role_id = ur.role_id
                  join permissions pm on pm.id = rp.permission_id where ur.user_id = u.id) as permissions,
            exists(select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id and r.is_staff) as is_staff
       from users u join user_profiles p on p.user_id = u.id
      where u.id = $1 and u.deleted_at is null`,
    [userId],
  );
  if (!u) return null;
  return {
    id: u.id, phone: u.phone, displayName: u.display_name, avatarUrl: u.avatar_url, accountType: u.account_type,
    status: u.status, phoneVerified: !!u.phone_verified_at, isDemo: u.is_demo,
    roles: u.roles ?? [], permissions: u.permissions ?? [], isStaff: u.is_staff,
  };
}

export function requireActor(a: Actor | null): Actor {
  if (!a) throw unauthorized();
  if (a.status !== "active") throw forbidden("حسابك موقوف. يرجى التواصل مع الدعم.");
  return a;
}

export function requireVerified(a: Actor | null, required = true): Actor {
  const actor = requireActor(a);
  if (required && !actor.phoneVerified) throw new AppError("FORBIDDEN", "يرجى توثيق رقم هاتفك أولاً لإتمام هذا الإجراء");
  return actor;
}

export function can(a: Actor | null, permission: string): boolean {
  return !!a && a.status === "active" && (a.roles.includes("super_admin") || a.permissions.includes(permission));
}

export function requirePermission(a: Actor | null, permission: string): Actor {
  const actor = requireActor(a);
  if (!can(actor, permission)) throw forbidden();
  return actor;
}
