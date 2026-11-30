import { Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthStore } from "@/stores";
import { DeleteAccountSection } from "./DeleteAccountSection";
import { EmailSection } from "./EmailSection";
import { PasswordSection } from "./PasswordSection";
import { ProfileSection } from "./ProfileSection";
import { SessionsSection } from "./SessionsSection";

export function AccountPage() {
	const user = useAuthStore(state => state.user);
	const isInitialized = useAuthStore(state => state.isInitialized);

	return (
		<div className="bg-background mx-auto min-h-screen w-full max-w-3xl lg:py-10">
			<PageHeader
				backTo="/settings"
				className="px-4 pt-6 pb-8 lg:px-8"
				description="Dados pessoais, senha, sessões e exclusão da conta"
				title="Minha conta"
			/>
			<div className="space-y-6 px-4 pb-8">
				{user ? (
					<>
						<ProfileSection name={user.name} />
						<EmailSection email={user.email} verified={user.emailVerified} />
						<PasswordSection />
						<SessionsSection />
						<DeleteAccountSection />
					</>
				) : isInitialized ? (
					<p className="text-muted-foreground">
						Entre na sua conta para gerenciar seus dados.{" "}
						<Link className="text-primary underline underline-offset-4" to="/auth">
							Entrar
						</Link>
					</p>
				) : null}
			</div>
		</div>
	);
}
