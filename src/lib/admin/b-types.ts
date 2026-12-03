/** Result returned by admin server actions to forms (useActionState). */
export interface ActionState {
  ok: boolean;
  error?: string;
  message?: string;
}

export const initialActionState: ActionState = { ok: false };
