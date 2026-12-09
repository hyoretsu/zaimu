import { useState } from "react";
import type { IconType } from "react-icons";

export interface AvatarSpec {
	color?: string;
	/** Dashed outline of an empty selection. */
	dashed?: boolean;
	icon?: IconType;
	initial?: string;
	logoUrl?: string;
}

/** Institution logo, icon or initial over the brand color. */
export function OptionAvatar({ avatar, size }: { avatar: AvatarSpec; size: number }) {
	const [failedLogo, setFailedLogo] = useState<string | null>(null);
	const logo = avatar.logoUrl && failedLogo !== avatar.logoUrl ? avatar.logoUrl : undefined;
	const color = avatar.color;
	const Icon = avatar.icon;
	return (
		<span
			aria-hidden="true"
			className="flex shrink-0 items-center justify-center overflow-hidden text-sm font-extrabold"
			style={{
				background: logo
					? "#fff"
					: color
						? `color-mix(in oklab, ${color} 14%, transparent)`
						: "transparent",
				border: logo
					? "1px solid rgba(255,255,255,.12)"
					: `${avatar.dashed ? "1.5px dashed" : "1px solid"} ${color ? `color-mix(in oklab, ${color} 33%, transparent)` : "rgba(255,255,255,.2)"}`,
				borderRadius: size > 34 ? 11 : 10,
				color: color ?? "#8b8b9e",
				height: size,
				width: size,
			}}
		>
			{logo ? (
				<img
					alt=""
					className="size-full object-cover"
					draggable={false}
					onError={() => setFailedLogo(logo)}
					src={logo}
				/>
			) : Icon ? (
				<Icon className="size-[18px]" />
			) : (
				avatar.initial
			)}
		</span>
	);
}
