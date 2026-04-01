import PusherClient from 'pusher-js'

export const getPusherClient = () => {
  if (typeof window === 'undefined') {
    return null;
  }

  if (!process.env.NEXT_PUBLIC_PUSHER_KEY) {
    throw new Error('NEXT_PUBLIC_PUSHER_KEY is not defined');
  }

  const w = window as any;
  if (!w.pusherClientInstance) {
    w.pusherClientInstance = new PusherClient(
      process.env.NEXT_PUBLIC_PUSHER_KEY,
      {
        cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER || 'mt1',
        authEndpoint: '/api/pusher/auth',
      }
    )
  }
  
  return w.pusherClientInstance as PusherClient;
}
