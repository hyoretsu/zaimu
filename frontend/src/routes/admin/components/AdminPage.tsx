import { Link } from "@tanstack/react-router";
import {
	LuChartNoAxesCombined,
	LuChevronRight,
	LuLandmark,
	LuNetwork,
	LuReceiptText,
	LuUsers,
} from "react-icons/lu";
import { AdminPageLayout } from "./AdminPageLayout";

const sections = [
	{
		description: "Consulte instituições globais e revise propostas de alterações, perfis e rendimentos.",
		icon: LuLandmark,
		title: "Instituições",
		to: "/admin/institutions",
	},
	{
		description: "Consulte as redes cripto globais e revise propostas de novas redes.",
		icon: LuNetwork,
		title: "Redes cripto",
		to: "/admin/networks",
	},
	{
		description: "Consulte a cobertura de juros e conversões cambiais.",
		icon: LuLandmark,
		LuChartNoAxesCombined,
		title: "Cobertura financeira",
		to: "/admin/history",
	},
	{
		description: "Gerencie impostos, faixas e versões de tributação.",
		icon: LuReceiptText,
		title: "Impostos",
		to: "/admin/taxes",
	},
	{
		description: "Busque usuários e gerencie permissões administrativas.",
		icon: LuUsers,
		title: "Usuários",
		to: "/admin/users",
	},
] as const;

export function AdminPage() {
	return (
		<AdminPageLayout
			description="Gerencie os cadastros e dados globais do aplicativo."
			root
			title="Administração"
		>
			<nav aria-label="Seções administrativas" className="grid gap-4 sm:grid-cols-2">
				{sections.map(section => (
					<Link
						className="group border-border bg-card hover:border-primary/40 hover:bg-accent/50 focus-visible:ring-ring flex cursor-pointer items-center gap-4 rounded-2xl border p-5 transition-colors focus-visible:ring-2 focus-visible:outline-none"
						key={section.to}
						to={section.to}
					>
						<span className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-2xl">
							<section.icon className="size-6" />
						</span>
						<div className="min-w-0 flex-1">
							<h2 className="text-base font-semibold">{section.title}</h2>
							<p className="text-muted-foreground mt-1 text-sm">{section.description}</p>
						</div>
						<LuChevronRight className="text-muted-foreground group-hover:text-primary size-5 shrink-0" />
					</Link>
				))}
			</nav>
		</AdminPageLayout>
	);
}
