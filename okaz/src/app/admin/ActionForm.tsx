"use client";
import { useActionState, type ReactNode } from "react";
import { SubmitButton, FormStatus, type ActionState } from "@/components/ui/client";

/** Generic client wrapper so server pages can render admin forms with inline status/errors. */
export function ActionForm({ action, children, submit, className, variant }: {
  action: (s: ActionState, f: FormData) => Promise<ActionState>; children: ReactNode; submit: string; className?: string; variant?: "primary" | "gold" | "outline" | "subtle";
}) {
  const [state, run] = useActionState(action, null);
  return (
    <form action={run} className={className ?? "space-y-3"}>
      {children}
      {state?.fields && <ul className="text-sm text-red-700">{Object.entries(state.fields).map(([k, v]) => <li key={k}>• {v}</li>)}</ul>}
      <FormStatus state={state?.fields ? { error: state.error } : state} />
      <SubmitButton variant={variant}>{submit}</SubmitButton>
    </form>
  );
}
