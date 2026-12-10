import { createContext, useContext } from "react";

/** `card` stacks the icon, text and actions vertically, for notices laid out side by side. */
export type ActionNoticeLayout = "card" | "row";

export const ActionNoticeLayoutContext = createContext<ActionNoticeLayout>("row");

export const useActionNoticeLayout = () => useContext(ActionNoticeLayoutContext);
