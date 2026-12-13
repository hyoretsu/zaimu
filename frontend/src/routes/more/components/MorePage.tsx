import { useQuery } from "@tanstack/react-query";
import { PageContainer } from "@/components/ui/PageContainer";
import { useBankSyncCountryAvailable } from "@/hooks/use-bank-sync";
import { getAdminAccess } from "@/lib/api";
import { useAuthStore } from "@/stores/auth";
import { getMoreMenu } from "./more-menu";
import { MoreCards } from "./MoreCards";
import { MoreList } from "./MoreList";

export function MorePage() {
	const authenticated = useAuthStore(state => state.isAuthenticated);
	const userId = useAuthStore(state => state.user?.id);
	const access = useQuery({
		enabled: authenticated,
		queryFn: () => getAdminAccess({}).then(result => result.data),
		queryKey: ["admin-access", userId],
		retry: false,
	});
	const isAdmin = access.data?.role === "ADMIN";
	const bankSyncAvailable = useBankSyncCountryAvailable().available;
	const options = { bankSyncAvailable, isAdmin };
	return (
		<PageContainer className="flex max-w-5xl flex-col gap-[22px] lg:gap-7">
			<header
				className="flex flex-col gap-1.5 px-0.5 lg:px-0"
				style={{ animation: "zIn .6s cubic-bezier(.22,.8,.3,1) both" }}
			>
				<h1 className="m-0 text-[30px] leading-[1.05] font-bold tracking-[-0.035em] text-[#f4f4f8] lg:text-[38px]">
					Mais
				</h1>
				<p className="m-0 text-sm text-[#8b8b9e] lg:text-[15px]">Explore todos os recursos</p>
			</header>
			<div className="flex flex-col gap-[22px] lg:hidden">
				<MoreList groups={getMoreMenu("mobile", options)} />
			</div>
			<div className="hidden flex-col gap-7 lg:flex">
				<MoreCards groups={getMoreMenu("desktop", options)} />
			</div>
		</PageContainer>
	);
}
