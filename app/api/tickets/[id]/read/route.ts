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
        if (!user) {
            return NextResponse.json({ error: 'Not authenticated' }, { status: 401 })
        }

        // Authorize that user owns the ticket
        const ticket = await prisma.ticket.findUnique({ where: { id } })
        if (!ticket || ticket.userId !== user.id) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
        }

        // Update all unread messages from ADMIN for this ticket
        const [_, newUnreadCount] = await prisma.$transaction([
            prisma.ticketMessage.updateMany({
                where: {
                    ticketId: id,
                    sender: 'ADMIN',
                    isRead: false,
                },
                data: {
                    isRead: true,
                },
            }),
            prisma.ticketMessage.count({
                where: {
                    sender: 'ADMIN',
                    isRead: false,
                    ticket: { userId: user.id }
                }
            })
        ])

        const pushPromises = [
            getPusherServer().trigger(`ticket_${id}`, 'messages-read', { reader: 'USER' }),
            getPusherServer().trigger(`user_tickets_${user.id}`, 'unread-count-reset', { unreadCount: newUnreadCount }),
            getPusherServer().trigger(`user_tickets_${user.id}`, 'ticket-read', { ticketId: id })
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
