"use client";

import type { ReactNode } from "react";

/** A question put to the user before something that spends gems or cannot be undone. */
export interface Ask {
  title: string;
  /** What will happen, in as much detail as the decision needs. */
  body?: ReactNode;
  /** The label of the button that goes ahead. */
  confirm: string;
  /** Marks a removal, so the button does not look like the next step. */
  danger?: boolean;
}

let show: ((ask: Ask) => Promise<boolean>) | undefined;

/** Set by the dialog once it is on the page. */
export function onAsk(handler: typeof show) {
  show = handler;
}

/** Asks in the app's own dialog, and resolves with whether the user went ahead. */
export function ask(question: Ask) {
  return show ? show(question) : Promise.resolve(false);
}
