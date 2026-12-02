import nodemailer from "nodemailer";

export interface EmailDetails {
	items?: { subtitle?: string; title: string }[];
	itemsHeading?: string;
	lines?: string[];
}

interface AuthEmail {
	/** Button and fallback link; omitted when the message already carries everything the reader needs. */
	actionLabel?: string;
	/** One-time code, shown large for the reader to type. */
	code?: string;
	details?: EmailDetails;
	preview: string;
	subject: string;
	to: string;
	url?: string;
}

const publicWebUrl = () => (process.env.PUBLIC_WEB_URL ?? "http://localhost:5173").replace(/\/$/, "");

const createTransport = () => {
	if (process.env.NODE_ENV === "test") return nodemailer.createTransport({ jsonTransport: true });

	const host = process.env.SMTP_HOST;
	if (!host) throw new Error("SMTP_HOST is required to send authentication emails");

	return nodemailer.createTransport({
		auth:
			process.env.SMTP_USER && process.env.SMTP_PASSWORD
				? { pass: process.env.SMTP_PASSWORD, user: process.env.SMTP_USER }
				: undefined,
		host,
		port: Number(process.env.SMTP_PORT ?? 587),
		secure: process.env.SMTP_SECURE === "true",
	});
};

const escapeHtml = (value: string) =>
	value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const detailsHtml = ({ items = [], itemsHeading, lines = [] }: EmailDetails) =>
	`${lines.map(line => `<p style="margin:16px 0 0;color:#57546B;font-size:16px;line-height:1.65">${escapeHtml(line)}</p>`).join("")}${
		items.length
			? `<div style="margin-top:24px">${itemsHeading ? `<p style="margin:0 0 8px;color:#77748A;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase">${escapeHtml(itemsHeading)}</p>` : ""}${items
					.map(
						item =>
							`<div style="margin-top:8px;padding:14px 16px;border:1px solid #E4E2F4;border-radius:14px"><p style="margin:0;color:#242424;font-size:15px;font-weight:800;line-height:1.4">${escapeHtml(item.title)}</p>${item.subtitle ? `<p style="margin:2px 0 0;color:#77748A;font-size:13px;line-height:1.4">${escapeHtml(item.subtitle)}</p>` : ""}</div>`,
					)
					.join("")}</div>`
			: ""
	}`;

const codeHtml = (code: string) =>
	`<p style="margin:28px 0 0;padding:18px;background:#F4F3FF;border:1px solid #E4E2F4;border-radius:14px;color:#4F53B7;font-size:34px;font-weight:800;letter-spacing:.32em;text-align:center">${escapeHtml(code)}</p>`;

const actionHtml = (actionLabel: string, url: string) => {
	const safeUrl = escapeHtml(url);
	return `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:28px">
											<tr>
												<td bgcolor="#4F53B7" style="border-radius:12px">
													<a href="${safeUrl}" target="_blank" style="display:inline-block;padding:14px 22px;color:#FFFFFF;font-size:15px;font-weight:800;line-height:1;text-decoration:none">${escapeHtml(actionLabel)}</a>
												</td>
											</tr>
										</table>
										<div style="margin-top:28px;padding:16px;background:#FFF8E6;border:1px solid #FFE7A6;border-radius:12px">
											<p style="margin:0 0 6px;color:#6B5A2B;font-size:12px;line-height:1.5;font-weight:700">Se o botão não funcionar, use este endereço:</p>
											<a href="${safeUrl}" target="_blank" style="color:#4F53B7;font-size:12px;line-height:1.5;word-break:break-all">${safeUrl}</a>
										</div>`;
};

export const authEmailHtml = ({
	actionLabel,
	code,
	details,
	preview,
	subject,
	url,
}: Omit<AuthEmail, "to">) => {
	const appUrl = escapeHtml(publicWebUrl());
	const bannerUrl = `${appUrl}/brand/zaimu-email-banner.png`;
	const safePreview = escapeHtml(preview);
	const safeSubject = escapeHtml(subject);

	return `<!doctype html>
		<html lang="pt-BR">
			<head>
				<meta charset="utf-8">
				<meta name="viewport" content="width=device-width,initial-scale=1">
				<title>${safeSubject}</title>
			</head>
			<body style="margin:0;padding:0;background:#F4F3FF;color:#242424;font-family:Figtree,Arial,sans-serif">
				<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${safePreview}</div>
				<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#F4F3FF">
					<tr>
						<td align="center" style="padding:40px 16px">
							<table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid #E4E2F4;border-radius:24px;box-shadow:0 16px 48px rgba(79,83,183,.12)">
								<tr>
									<td style="height:8px;background:#4F53B7;border-radius:24px 24px 0 0;font-size:0;line-height:8px">&nbsp;</td>
								</tr>
								<tr>
									<td align="center" style="padding:32px 32px 28px">
										<a href="${appUrl}" style="display:inline-block;text-decoration:none" target="_blank">
											<img src="${bannerUrl}" width="360" alt="Zaimu - the app for finances" style="display:block;width:100%;max-width:360px;height:auto;border:0">
										</a>
									</td>
								</tr>
								<tr>
									<td style="border-top:1px solid #ECEAF7;padding:32px">
										<h1 style="margin:0 0 12px;color:#242424;font-size:28px;line-height:1.25;font-weight:800">${safeSubject}</h1>
										<p style="margin:0;color:#57546B;font-size:16px;line-height:1.65">${safePreview}</p>
										${code ? codeHtml(code) : ""}
										${details ? detailsHtml(details) : ""}
										${actionLabel && url ? actionHtml(actionLabel, url) : ""}
									</td>
								</tr>
								<tr>
									<td align="center" style="padding:22px 32px;background:#F8F7FC;border-radius:0 0 24px 24px;color:#77748A;font-size:12px;line-height:1.5">
										<strong style="color:#4F53B7">Zaimu</strong> · Seu dinheiro, sem ruído.<br>
										Mensagem automática. Não responda este e-mail.
									</td>
								</tr>
							</table>
						</td>
					</tr>
				</table>
			</body>
		</html>`;
};

export const sendEmail = async ({ actionLabel, code, details, preview, subject, to, url }: AuthEmail) => {
	const from = process.env.SMTP_FROM ?? "Zaimu <nao-responda@zaimu.app>";
	await createTransport().sendMail({
		from,
		html: authEmailHtml({ actionLabel, code, details, preview, subject, url }),
		subject,
		text: [
			subject,
			preview,
			code ? `Código: ${code}` : "",
			...(details?.lines ?? []),
			details?.items?.length
				? [
						details.itemsHeading,
						...details.items.map(
							item => `- ${item.title}${item.subtitle ? ` (${item.subtitle})` : ""}`,
						),
					]
						.filter(Boolean)
						.join("\n")
				: "",
			actionLabel && url ? `${actionLabel}: ${url}` : "",
			"Zaimu · Seu dinheiro, sem ruído.",
		]
			.filter(Boolean)
			.join("\n\n"),
		to,
	});
};

export const verificationUrl = (token: string) =>
	`${publicWebUrl()}/auth/verify-email?token=${encodeURIComponent(token)}`;

export const resetPasswordUrl = (token: string) =>
	`${publicWebUrl()}/auth/reset-password?token=${encodeURIComponent(token)}`;

export const sendVerificationEmail = (email: string, token: string) =>
	sendEmail({
		actionLabel: "Confirmar e-mail",
		preview: "Confirme seu e-mail para proteger seus dados financeiros.",
		subject: "Confirme seu e-mail",
		to: email,
		url: verificationUrl(token),
	});

export const sendVerificationCodeEmail = (email: string, code: string) =>
	sendEmail({
		code,
		preview: "Digite o código abaixo no Zaimu para confirmar seu e-mail. Ele expira em 10 minutos.",
		subject: "Confirme seu e-mail",
		to: email,
	});

export const sendPasswordResetCodeEmail = (email: string, code: string) =>
	sendEmail({
		code,
		preview:
			"Digite o código abaixo no Zaimu para redefinir sua senha. Ele expira em 10 minutos. Ignore esta mensagem caso não tenha sido você.",
		subject: "Redefina sua senha",
		to: email,
	});

export const sendPasswordResetEmail = (email: string, token: string) =>
	sendEmail({
		actionLabel: "Redefinir senha",
		preview:
			"Recebemos uma solicitação para redefinir sua senha. Ignore esta mensagem caso não tenha sido você.",
		subject: "Redefina sua senha",
		to: email,
		url: resetPasswordUrl(token),
	});
