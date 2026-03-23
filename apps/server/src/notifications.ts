import nodemailer from 'nodemailer';
import webpush from 'web-push';
import { env, hasSmtpConfig, hasWebPushConfig } from './config.js';
import { listPushSubscriptions, logNotification } from './db.js';
import type { HotspotEvent } from './types.js';

let transporter: nodemailer.Transporter | null = null;

if (hasSmtpConfig) {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
}

if (hasWebPushConfig) {
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
}

export async function sendNotifications(hotspot: HotspotEvent) {
  await Promise.allSettled([
    sendEmailNotification(hotspot),
    sendBrowserPush(hotspot),
  ]);
}

async function sendEmailNotification(hotspot: HotspotEvent) {
  if (!transporter || !env.NOTIFY_EMAIL_TO) {
    return;
  }

  try {
    await transporter.sendMail({
      from: env.SMTP_FROM,
      to: env.NOTIFY_EMAIL_TO,
      subject: `[Hot Monitor] ${hotspot.keyword} 出现新热点`,
      text: `${hotspot.title}\n\n${hotspot.summary}\n\n${hotspot.rationale}`,
      html: `<h2>${hotspot.title}</h2><p>${hotspot.summary}</p><p>${hotspot.rationale}</p>`,
    });
    logNotification(hotspot.id, 'email', 'sent');
  } catch (error) {
    logNotification(hotspot.id, 'email', 'failed', error instanceof Error ? error.message : 'Unknown error');
  }
}

async function sendBrowserPush(hotspot: HotspotEvent) {
  if (!hasWebPushConfig) {
    return;
  }

  const payload = JSON.stringify({
    title: `新热点: ${hotspot.keyword}`,
    body: hotspot.title,
    url: env.APP_URL,
  });

  const subscriptions = listPushSubscriptions();

  await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: {
              p256dh: subscription.p256dh,
              auth: subscription.auth,
            },
          },
          payload,
        );
        logNotification(hotspot.id, 'web-push', 'sent');
      } catch (error) {
        logNotification(
          hotspot.id,
          'web-push',
          'failed',
          error instanceof Error ? error.message : 'Unknown error',
        );
      }
    }),
  );
}

export function verifyEmailTransport() {
  if (!transporter) {
    return Promise.resolve(false);
  }

  return transporter.verify();
}
