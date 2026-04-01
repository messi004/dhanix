export const dynamic = "force-dynamic";

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { getCurrentUser } from '@/lib/auth'

const ALLOWED_STATUSES = ['OPEN', 'PENDING', 'CLOSED']

async function requireAdmin() {
    const user = await getCurrentUser()
    if (!user || user.role !== 'ADMIN') {
        return null
    }
    return user
}

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin()
        if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })

        const { id } = await context.params
        const ticket = await prisma.ticket.findUnique({
            where: { id },
            include: {
                user: { select: { email: true } },
                messages: { orderBy: { createdAt: 'asc' } },
            },
        })

        if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

        return NextResponse.json({ ticket })
    } catch (error) {
        console.error('Admin ticket GET error:', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin()
        if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })

        const { id } = await context.params
        const body = await request.json()

        if (!body.message || body.message.length < 2) {
            return NextResponse.json({ error: 'Message is too short' }, { status: 400 })
        }

        const ticket = await prisma.ticket.findUnique({ where: { id } })
        if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

        // Create message and optionally update ticket status
        const message = await prisma.ticketMessage.create({
            data: {
                ticketId: id,
                sender: 'ADMIN',
                message: body.message,
            },
        })

        // Update ticket status to PENDING (Waiting for user) if it's currently OPEN or CLOSED
        let currentStatus = ticket.status;
        if (ticket.status === 'OPEN' || ticket.status === 'CLOSED') {
            await prisma.ticket.update({
                where: { id },
                data: { status: 'PENDING' }
            })
            currentStatus = 'PENDING';
        }

        const payload = { 
            ticketId: id, 
            status: currentStatus, 
            sender: 'ADMIN',
            messageCountIncrement: 1, 
            isNewMessage: true
        };
        const { getPusherServer } = await import('@/lib/pusher');
        const pusherServer = getPusherServer();
        const pushPromises = [
            pusherServer.trigger(`user_tickets_${ticket.userId}`, 'ticket-updated', payload),
            pusherServer.trigger('admin-tickets', 'ticket-updated', payload),
            pusherServer.trigger(`ticket_${id}`, 'new-message', message)
        ];
        await Promise.allSettled(pushPromises).then(results => {
            results.forEach((res, index) => {
                if (res.status === 'rejected') {
                    const ch = index === 0 ? `user_tickets_${ticket.userId}` : index === 1 ? 'admin-tickets' : `ticket_${id}`;
                    console.error(`Pusher trigger failed for ${ch}:`, res.reason);
                }
            });
        });

        return NextResponse.json({ message: 'Reply sent', data: message })
    } catch (error) {
        console.error('Admin ticket POST error:', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}
export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> }
) {
    try {
        const admin = await requireAdmin()
        if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })

        const { id } = await context.params
        const body = await request.json()

        if (!body.status) {
            return NextResponse.json({ error: 'Status is required' }, { status: 400 })
        }

        if (!ALLOWED_STATUSES.includes(body.status)) {
            return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
        }

        const ticket = await prisma.ticket.findUnique({ where: { id } })
        if (!ticket) return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })

        const updatedTicket = await prisma.ticket.update({
            where: { id },
            data: { status: body.status }
        })

        const payload = {
            ticketId: id,
            status: updatedTicket.status,
            sender: 'SYSTEM'
        }
        const { getPusherServer } = await import('@/lib/pusher');
        const pusherServer = getPusherServer();
        const pushPromises = [
            pusherServer.trigger(`user_tickets_${ticket.userId}`, 'ticket-updated', payload),
            pusherServer.trigger('admin-tickets', 'ticket-updated', payload),
            pusherServer.trigger(`ticket_${id}`, 'ticket-updated', payload)
        ];
        await Promise.allSettled(pushPromises);

        return NextResponse.json({ message: 'Ticket updated', ticket: updatedTicket })
    } catch (error) {
        console.error('Admin ticket PATCH error:', error)
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
    }
}
