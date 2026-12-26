import { createTransport } from 'nodemailer';

export interface Mailer { send(to: string, subject: string, text: string): Promise<void> }

/** For a town on your own computer: what would have been mailed is shown on the console. */
export const consoleMailer: Mailer = { send: async (to, subject, text) => { console.log(`\nMail to ${to}: ${subject}\n${text}\n`); } };

/** Throws at once on an address for the mail server that makes no sense. */
export function smtpMailer(url: string, from: string): Mailer {
  const mail = createTransport({ url, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15_000 });
  // Plain text only, and nothing in it is ever fetched from a file or another site.
  return { send: async (to, subject, text) => { await mail.sendMail({ from, to: { name: '', address: to }, subject, text, disableFileAccess: true, disableUrlAccess: true }); } };
}
