// Sends an email to Luca through Resend. The API key and the address are set in
// Cloudflare (RESEND_API_KEY, CONTACT_TO), never in this public repository.
export const canMail = (env) => !!(env.RESEND_API_KEY && env.CONTACT_TO);

/** `message` is { subject, text, html, reply_to }. Resolves to true when Resend took it. */
export async function mail(env, message) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.CONTACT_FROM || 'Fulcrum website <onboarding@resend.dev>', to: [env.CONTACT_TO], ...message }),
  });
  if (!r.ok) console.log('resend failed', r.status, await r.text());
  return r.ok;
}
