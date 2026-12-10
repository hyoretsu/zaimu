import type { CSSProperties } from "react";
import { ACCENT } from "./transaction-kinds";

/** Outlined footer button of the flow dialogs (discard, back). */
export const flowSecondaryButton =
	"flex h-11 cursor-pointer items-center gap-1.5 rounded-[13px] border border-white/10 bg-transparent px-3.5 text-sm font-semibold text-[#c4c4d2] transition-colors hover:bg-white/6 disabled:cursor-not-allowed disabled:opacity-50";

/** Filled accent button of the flow dialogs (save); pair it with `flowPrimaryButtonStyle`. */
export const flowPrimaryButton =
	"flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[13px] px-[18px] text-sm font-bold whitespace-nowrap transition-[background,color,transform] duration-200 active:scale-[.97] disabled:cursor-not-allowed";

export const flowPrimaryButtonStyle = (enabled: boolean): CSSProperties => ({
	background: enabled ? ACCENT : "oklch(0.55 0.21 285 / .3)",
	border: `1px solid rgba(255,255,255,${enabled ? ".22" : ".08"})`,
	boxShadow: enabled ? "inset 0 1px 0 rgba(255,255,255,.25)" : "none",
	color: enabled ? "#fff" : "rgba(255,255,255,.55)",
});

/** Single-line field trigger (store, tags) matching the flow inputs. */
export const flowFieldTrigger =
	"flex h-[46px] w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border border-white/9 bg-white/4 px-3.5 text-left text-sm text-[#f4f4f8] transition-[border-color,background] duration-250 hover:border-white/22 disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:border-[oklch(0.7_0.18_285/.6)] data-[state=open]:bg-[oklch(0.55_0.21_285/.1)]";

/** Popover panel of the flow pickers; pair it with `flowPanelStyle`. */
export const flowPanel = "zc-panel gap-1 overflow-hidden rounded-2xl border border-white/10 p-1.5 ring-0";

export const flowPanelStyle: CSSProperties = { background: "rgba(24,24,32,.98)" };

/** Search or create input at the top of a flow picker panel. */
export const flowPanelInput =
	"h-9 w-full min-w-0 rounded-[10px] border border-white/8 bg-white/4 px-2.5 text-[13px] text-[#f4f4f8] outline-none placeholder:text-[#6b6b7e] focus:border-[oklch(0.7_0.18_285/.6)]";

/** Selectable row of a flow picker panel; selected rows also get `flowOptionSelectedStyle`. */
export const flowOption =
	"flex w-full cursor-pointer items-center gap-2.5 rounded-[11px] px-2 py-[7px] text-left text-[13px] font-semibold text-[#f4f4f8] transition-colors hover:bg-white/6 disabled:cursor-not-allowed disabled:opacity-50";

export const flowOptionSelectedStyle: CSSProperties = { background: "oklch(0.55 0.21 285 / .16)" };

/** Muted message inside a flow picker panel (empty, error). */
export const flowPanelNote = "p-2.5 text-[13px] text-[#75758a]";
