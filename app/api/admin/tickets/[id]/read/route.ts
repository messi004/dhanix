import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'
import { getPusherServer } from '@/lib/pusher'

export async function POST(
    request: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params
        const user = await getCurrentUser()
        if (!user || user.role !== 'ADMIN') {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
        }

        // Execute update and count atomically to prevent race condition
        const [_, newUnreadCount] = await prisma.$transaction([
            prisma.ticketMessage.updateMany({
                where: {
                    ticketId: id,
                    sender: 'USER',
                    isRead: false,
                },
                data: {
                    isRead: true,
                },
            }),
            prisma.ticketMessage.count({
                where: {
                    sender: 'USER',
                    isRead: false
                }
            })
        ])

        const pushPromises = [
            getPusherServer().trigger(`ticket_${id}`, 'messages-read', { reader: 'ADMIN' }),
            getPusherServer().trigger('admin-tickets', 'unread-count-reset', { unreadCount: newUnreadCount }),
            getPusherServer().trigger('admin-tickets', 'ticket-read', { ticketId: id })
        ];
        const pushResults = await Promise.allSettled(pushPromises);
        pushResults.forEach((result, idx) => {
            if (result.status === 'rejected') {
                console.error(`Pusher trigger ${idx} failed:`, result.reason);
            }
        });

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Mark read error:', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}
