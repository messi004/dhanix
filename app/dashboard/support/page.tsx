'use client'

import { useState, useEffect } from 'react'
import { toast } from 'react-hot-toast'
import Link from 'next/link'
import { PlusCircle, MessageSquare, LifeBuoy } from 'lucide-react'
import { getPusherClient } from '@/lib/pusher-client'

interface Ticket {
    id: string; subject: string; status: string; createdAt: string;
    _count: { messages: number }; unreadCount: number;
}

export default function SupportPage() {
    const [tickets, setTickets] = useState<Ticket[]>([])
    const [loading, setLoading] = useState(true)
    const [subject, setSubject] = useState('')
    const [message, setMessage] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [showNew, setShowNew] = useState(false)

    useEffect(() => {
        let channelName = ''
        let channel: any = null
        const abortController = new AbortController()
        
        const fetchTickets = () => {
            fetch('/api/tickets', { signal: abortController.signal })
                .then(r => {
                    if (!r.ok) throw new Error('Failed to fetch tickets');
                    return r.json();
                })
                .then(d => {
                    if (abortController.signal.aborted) return;
                    setTickets(d.tickets || [])
                    if (d.userId) {
                        const pusherClient = getPusherClient()
                        if (!pusherClient) return;

                        channelName = `user_tickets_${d.userId}`
                        channel = pusherClient.subscribe(channelName)
                        
                        channel.bind('ticket-created', (newTicket: Ticket) => {
                            setTickets(prev => {
                                if (prev.find(t => t.id === newTicket.id)) return prev
                                return [newTicket, ...prev]
                            })
                        })

                        channel.bind('ticket-updated', (data: any) => {
                            setTickets(prev => prev.map(t => {
                                if (t.id !== data.ticketId) return t
                                return {
                                    ...t,
                                    status: data.status || t.status,
                                    _count: data.messageCountIncrement 
                                        ? { messages: (t._count?.messages || 0) + data.messageCountIncrement } 
                                        : t._count,
                                    unreadCount: (data.sender === 'ADMIN') 
                                        ? (t.unreadCount || 0) + 1 
                                        : t.unreadCount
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
                })
                .catch(err => {
                    if (err.name === 'AbortError') return;
                    console.error('Fetch tickets error:', err);
                    toast.error('Failed to load tickets');
                })
                .finally(() => {
                    if (!abortController.signal.aborted) {
                        setLoading(false)
                    }
                })
        }

        fetchTickets()

        return () => {
            abortController.abort()
            if (channel && channelName) {
                channel.unbind_all()
                const pusherClient = getPusherClient()
                if (pusherClient) {
                    pusherClient.unsubscribe(channelName)
                }
            }
        }
    }, [])

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault()
        setSubmitting(true)
        try {
            const res = await fetch('/api/tickets', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subject, message }),
            })
            if (!res.ok) {
                let msg = 'Failed to create ticket';
                try {
                    const data = await res.json();
                    msg = data.error || msg;
                } catch (e) {
                    try { msg = await res.text() || msg; } catch (e2) {}
                }
                throw new Error(msg);
            }
            const data = await res.json()
            
            setTickets(prev => {
                if (prev.find(t => t.id === data.ticket.id)) return prev;
                return [data.ticket, ...prev];
            })
            
            setSubject('')
            setMessage('')
            setShowNew(false)
            toast.success('Ticket created')
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to create ticket')
        } finally {
            setSubmitting(false)
        }
    }

    if (loading) return <div className="loading-page"><div className="spinner" /></div>

    return (
        <div className="animate-fade-in">
            <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h1>Support Tickets</h1>
                <button onClick={() => setShowNew(!showNew)} className="btn btn-primary">
                    <PlusCircle size={18} /> New Ticket
                </button>
            </div>

            {showNew && (
                <div className="card" style={{ marginBottom: 24 }}>
                    <h2 style={{ fontSize: 18, marginBottom: 16 }}>Create New Ticket</h2>
                    <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                        <div>
                            <label className="label">Subject</label>
                            <input className="input" value={subject} onChange={e => setSubject(e.target.value)} required placeholder="Brief summary of your issue" />
                        </div>
                        <div>
                            <label className="label">Message</label>
                            <textarea className="input" value={message} onChange={e => setMessage(e.target.value)} required rows={4} placeholder="Describe your issue in detail..." />
                        </div>
                        <div style={{ display: 'flex', gap: 12 }}>
                            <button type="submit" className="btn btn-primary" disabled={submitting}>
                                {submitting ? <span className="spinner" /> : 'Submit Ticket'}
                            </button>
                            <button type="button" onClick={() => setShowNew(false)} className="btn btn-secondary">
                                Cancel
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {tickets.length === 0 ? (
                <div className="empty-state">
                    <LifeBuoy size={48} style={{ color: 'var(--text-muted)', marginBottom: 16 }} />
                    <p>You haven't created any support tickets yet.</p>
                </div>
            ) : (
                <div className="card">
                    {/* Desktop table */}
                    <div className="table-container desktop-only">
                        <table>
                            <thead><tr><th>Subject</th><th>Messages</th><th>Status</th><th>Date</th><th>Actions</th></tr></thead>
                            <tbody>
                                {tickets.map(t => (
                                    <tr key={t.id}>
                                        <td style={{ fontWeight: 600 }}>{t.subject}</td>
                                        <td><MessageSquare size={14} style={{ marginRight: 4 }} />{t._count?.messages || 0}</td>
                                        <td>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span className={`badge badge-${t.status === 'OPEN' ? 'success' : t.status === 'PENDING' ? 'warning' : 'danger'}`}>
                                                    {t.status}
                                                </span>
                                                {t.unreadCount > 0 && <span className="badge badge-danger" style={{ fontSize: 10, padding: '2px 6px' }}>{t.unreadCount} New</span>}
                                            </div>
                                        </td>
                                        <td style={{ color: 'var(--text-muted)' }}>{new Date(t.createdAt).toLocaleDateString()}</td>
                                        <td>
                                            <Link href={`/dashboard/support/${t.id}`} className="btn btn-secondary btn-sm">View</Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {/* Mobile list */}
                    <div className="mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {tickets.map(t => (
                            <Link href={`/dashboard/support/${t.id}`} key={t.id} style={{
                                padding: 14, borderRadius: 12, textDecoration: 'none', color: 'inherit',
                                background: 'var(--bg-secondary)', border: '1px solid var(--border-color)',
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                                    <span style={{ fontWeight: 600, fontSize: 14 }}>{t.subject}</span>
                                    <div style={{ display: 'flex', gap: 4 }}>
                                        {t.unreadCount > 0 && <span className="badge badge-danger" style={{ fontSize: 10, padding: '2px 6px' }}>{t.unreadCount}</span>}
                                        <span className={`badge badge-${t.status === 'OPEN' ? 'success' : t.status === 'PENDING' ? 'warning' : 'danger'}`}>
                                            {t.status}
                                        </span>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><MessageSquare size={12} /> {t._count?.messages || 0} msgs</span>
                                    <span>{new Date(t.createdAt).toLocaleDateString()}</span>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            )}
        </div>
    )
}
