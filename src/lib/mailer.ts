import nodemailer, { type Transporter } from 'nodemailer';
import type { SmtpStatusSummary } from '../types/timetable.ts';

function readSmtpConfig() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || '587') || 587;
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || user || 'noreply@campusgrid.edu').trim();

  const configured = Boolean(host && user && pass);
  return { configured, host, port, user, pass, from };
}

export function getSmtpStatus(): SmtpStatusSummary {
  const cfg = readSmtpConfig();
  return {
    configured: cfg.configured,
    fromAddress: cfg.configured ? cfg.from : undefined,
  };
}

let cachedTransporter: Transporter | null = null;
let cachedConfigKey = '';

function getTransporter(): { transporter: Transporter; from: string } | null {
  const cfg = readSmtpConfig();
  if (!cfg.configured) return null;

  const key = `${cfg.host}|${cfg.port}|${cfg.user}`;
  if (!cachedTransporter || cachedConfigKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 465,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
    cachedConfigKey = key;
  }

  return { transporter: cachedTransporter, from: cfg.from };
}

export async function dispatchEmailMessage(params: {
  to?: string | null;
  subject: string;
  text: string;
  html?: string;
}): Promise<{
  deliveryMode: 'smtp' | 'outbox';
  deliveryStatus: 'sent' | 'queued_no_smtp' | 'failed';
  errorMessage?: string;
}> {
  const recipient = (params.to || '').trim();
  const client = getTransporter();

  if (!client || !recipient) {
    return {
      deliveryMode: 'outbox',
      deliveryStatus: 'queued_no_smtp',
      errorMessage: !recipient ? 'No email address on file for recipient (logged in outbox).' : undefined,
    };
  }

  try {
    await client.transporter.sendMail({
      from: client.from,
      to: recipient,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return {
      deliveryMode: 'smtp',
      deliveryStatus: 'sent',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
    return {
      deliveryMode: 'smtp',
      deliveryStatus: 'failed',
      errorMessage: msg,
    };
  }
}
