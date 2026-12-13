import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import type { MoreMenuItem } from "./more-menu";

/** Route link, or a plain anchor for external targets such as `mailto:`. */
export function MoreMenuLink({ item, ...props }: { item: MoreMenuItem } & Omit<ComponentProps<"a">, "href">) {
	if (item.href !== undefined) return <a href={item.href} {...props} />;
	return <Link to={item.to} {...props} />;
}
