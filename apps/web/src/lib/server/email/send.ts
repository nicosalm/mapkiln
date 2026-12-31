// Sending through Cloudflare Email Service's binding (wrangler.jsonc `send_email`), from the one
// sender address. Each send is one recipient: nobody's address reaches anyone else.
import { type OutgoingEmail, SENDER } from './messages';

export async function sendAll(binding: SendEmail, emails: readonly OutgoingEmail[]): Promise<void> {
	for (const email of emails) {
		await binding.send({
			from: SENDER,
			to: email.to,
			subject: email.subject,
			text: email.text,
			html: email.html,
			...(email.replyTo ? { replyTo: email.replyTo } : {}),
		});
	}
}
