'use client'

import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import Link from 'next/link'
import { XCircle, MessageSquare } from 'lucide-react'
import { getPusherClient } from '@/lib/pusher-client'

interface Ticket {
    id: string; subject: string; status: string; createdAt: string;
    user: { email: string }; _count: { messages: number }; unreadCount: number;
}

export default function AdminTicketsPage() {
    const [tickets, setTickets] = useState<Ticket[]>([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        const abortController = new AbortController()
        
        const fetchTickets = () => {
            fetch('/api/admin?resource=tickets', { signal: abortController.signal })
                .then(async r => {
                    if (!r.ok) {
                        let msg = 'Failed to load tickets';
                        try {
                            const errObj = await r.json();
                            msg = errObj.error || errObj.message || msg;
                        } catch (e) {
                            try { msg = await r.text() || msg; } catch (e2) {}
                        }
                        if (abortController.signal.aborted) return;
                        toast.error(msg);
                        setTickets([]);
                        const error = new Error(msg);
                        (error as any).handled = true;
                        throw error;
                    }
                    return r.json();
                })
                .then(d => {
                    if (abortController.signal.aborted) return;
                    setTickets(d.tickets || [])
                })
                .catch(err => {
                    if (err.name === 'AbortError' || (err as any).handled) return;
                    console.error('Fetch tickets error:', err)
                    toast.error('Failed to load tickets')
                    setTickets([])
                })
                .finally(() => {
                    if (!abortController.signal.aborted) {
                        setLoading(false)
                    }
                })
        }

        fetchTickets()

        const pusherClient = getPusherClient()
        let channel: any = null;

        if (pusherClient) {
            channel = pusherClient.subscribe('admin-tickets')
            
            channel.bind('ticket-created', (newTicket: Ticket) => {
                if (!newTicket || typeof newTicket !== 'object' || !newTicket.id || !newTicket.status) return;
                const validTicket = {
                    ...newTicket,
                    user: newTicket.user || { email: 'unknown@user' },
                    _count: newTicket._count || { messages: 0 },
                    unreadCount: newTicket.unreadCount || 0
                };
                if (!validTicket.user.email) validTicket.user.email = 'unknown@user';
                setTickets(prev => {
                    if (prev.find(t => t.id === validTicket.id)) return prev
                    return [validTicket, ...prev]
                })
            })

            channel.bind('ticket-updated', (data: { ticketId: string; status?: string; messageCountIncrement?: number; sender?: string }) => {
                if (!data || !data.ticketId) return;
                setTickets(prev => prev.map(t => {
                    if (t.id !== data.ticketId) return t
                    return {
                        ...t,
                        status: data.status || t.status,
                        _count: data.messageCountIncrement 
                            ? { messages: (t._count?.messages || 0) + data.messageCountIncrement } 
                            : t._count,
                        unreadCount: (data.sender === 'USER') 
                            ? (t.unreadCount || 0) + 1 
                            : (t.unreadCount || 0)
                    }
                }))
            })

            channel.bind('ticket-read', (data: { ticketId: string }) => {
                if (!data || !data.ticketId) return;
                setTickets(prev => prev.map(t => {
                    if (t.id !== data.ticketId) return t
                    return { ...t, unreadCount: 0 }
                }))
            })
        }

        return () => {
            abortController.abort()
            if (pusherClient) {
                pusherClient.unsubscribe('admin-tickets')
            }
        }
    }, [])

    const closeTicket = async (ticketId: string) => {
        try {
            const res = await fetch('/api/admin?action=close-ticket', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ticketId }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            toast.success('Ticket closed')
            setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, status: 'CLOSED' } : t))
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed')
        }
    }

    if (loading) return <div className="loading-page"><div className="spinner" /></div>

    const statusBadge = (s: string) => {
        const map: Record<string, string> = { OPEN: 'badge-success', PENDING: 'badge-warning', CLOSED: 'badge-danger' }
        return map[s] || 'badge-info'
    }

    return (
        <div className="animate-fade-in">
            <div className="page-header"><h1>Support Tickets</h1></div>
            <div className="card">
                {/* Desktop table */}
                <div className="table-container desktop-only">
                    <table>
                        <thead><tr><th>User</th><th>Subject</th><th>Messages</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
                        <tbody>
                            {tickets.map(t => (
                                <tr key={t.id}>
                                    <td>{t.user.email}</td>
                                    <td style={{ fontWeight: 600 }}>{t.subject}</td>
                                    <td><MessageSquare size={14} style={{ marginRight: 4 }} />{t._count?.messages ?? 0}</td>
                                    <td>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <span className={`badge ${statusBadge(t.status)}`}>{t.status}</span>
                                            {t.unreadCount > 0 && <span className="badge badge-danger" style={{ fontSize: 10, padding: '2px 6px' }}>{t.unreadCount} New</span>}
                                        </div>
                                    </td>
                                    <td style={{ color: 'var(--text-muted)' }}>{new Date(t.createdAt).toLocaleDateString()}</td>
                                    <td>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <Link href={`/admin/tickets/${t.id}`} className="btn btn-secondary btn-sm">Reply</Link>
                                            {t.status !== 'CLOSED' && (
                                                <button onClick={() => closeTicket(t.id)} className="btn btn-danger btn-sm"><XCircle size={14} /> Close</button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Mobile card list */}
                <div className="mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {tickets.map(t => (
                        <div key={t.id} style={{
                            padding: 14, borderRadius: 12,
                            background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                <span style={{ fontWeight: 600, fontSize: 14, flex: 1 }}>{t.subject}</span>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {t.unreadCount > 0 && <span className="badge badge-danger" style={{ fontSize: 10, padding: '2px 6px' }}>{t.unreadCount}</span>}
                                    <span className={`badge ${statusBadge(t.status)}`}>{t.status}</span>
                                </div>
                            </div>
                            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 4 }}>{t.user.email}</div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)', marginBottom: 8 }}>
                                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><MessageSquare size={12} /> {t._count?.messages ?? 0} messages</span>
                                <span>{new Date(t.createdAt).toLocaleDateString()}</span>
                            </div>
                            <div style={{ display: 'flex', gap: 8 }}>
                                <Link href={`/admin/tickets/${t.id}`} className="btn btn-secondary btn-sm" style={{ flex: 1 }}>Reply</Link>
                                {t.status !== 'CLOSED' && (
                                    <button onClick={() => closeTicket(t.id)} className="btn btn-danger btn-sm" style={{ flex: 1 }}><XCircle size={14} /> Close</button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}
