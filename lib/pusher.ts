import Pusher from 'pusher'

const globalForPusher = global as unknown as { pusher: Pusher | undefined }

export const getPusherServer = (): Pusher => {
  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;

  if (!appId || !key || !secret) {
    throw new Error('Missing required Pusher environment variables (PUSHER_APP_ID, NEXT_PUBLIC_PUSHER_KEY, PUSHER_SECRET)');
  }

  if (globalForPusher.pusher) {
    return globalForPusher.pusher;
  }

  const newPusher = new Pusher({
    appId,
    key,
    secret,
    cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'mt1',
    useTLS: true,
  });

  globalForPusher.pusher = newPusher;

  return newPusher;
}
