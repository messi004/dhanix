import { NextResponse } from 'next/server'
import { getPusherServer } from '@/lib/pusher'
import { getCurrentUser } from '@/lib/auth'

export async function POST(request: Request) {
    try {
        const user = await getCurrentUser()
        if (!user) {
            return new NextResponse('Unauthorized', { status: 401 })
        }

        const body = await request.formData()
        const socketId = body.get('socket_id') as string
        const channelName = body.get('channel_name') as string

        if (!socketId || !channelName) {
            return new NextResponse('Missing parameters', { status: 400 })
        }

        // Security check: Only allow users to subscribe to their own private channels
        if (channelName.startsWith('private-user_updates_')) {
            const channelUserId = channelName.replace('private-user_updates_', '')
            if (channelUserId !== user.id) {
                return new NextResponse('Forbidden', { status: 403 })
            }
        } else {
            // Deny by default for any other private or presence channels
            // (e.g. admin channels should have their own separate check if added later)
            return new NextResponse('Forbidden', { status: 403 })
        }

        const pusher = getPusherServer()
        const authResponse = pusher.authorizeChannel(socketId, channelName)

        return NextResponse.json(authResponse)
    } catch (error) {
        console.error('Pusher auth error:', error)
        return new NextResponse('Internal Server Error', { status: 500 })
    }
}
