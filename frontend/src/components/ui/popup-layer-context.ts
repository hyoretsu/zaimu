import { createContext } from "react";

// Portals retain React context, so popups can stay above their owning dialog.
export const PopupLayerContext = createContext(49);

// Portaled popups outlive their owner's DOM, so they follow the enclosing dialog's open state.
export const DialogOpenContext = createContext(true);
