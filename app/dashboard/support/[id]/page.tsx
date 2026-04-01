'use client'

import { useState, useEffect, use, useCallback, useRef } from 'react'
import { toast } from 'react-hot-toast'
import Link from 'next/link'
import { ArrowLeft, Send, Check, CheckCheck } from 'lucide-react'
import { getPusherClient } from '@/lib/pusher-client'

interface Message {
    id: string; sender: string; message: string; createdAt: string; isRead: boolean
}

interface TicketData {
    id: string; subject: string; status: string; createdAt: string;
    messages: Message[]; user: { email: string }
}

export default function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params)
    const [ticket, setTicket] = useState<TicketData | null>(null)
    const [message, setMessage] = useState('')
    const [loading, setLoading] = useState(true)
    const [sending, setSending] = useState(false)
    const messagesEndRef = useRef<HTMLDivElement>(null)

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }

    useEffect(() => {
        scrollToBottom()
    }, [ticket?.messages?.length])

    // Base64 Pop sound
    const playPop = () => {
        const audio = new Audio("data:audio/wav;base64,UklGRm4AAABXQVZFRm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSYAAAB8fX19fX19fX19fX19fX19fX2BgYGBgIGBf39/f3+Af39/f3+Af39/f39/f4CAgA==")
        audio.volume = 0.5
        audio.play().catch(() => {})
    }

    const markAsRead = useCallback(async () => {
        try {
            await fetch(`/api/tickets/${id}/read`, { method: 'POST' })
        } catch (e) {
            console.error('Failed to mark ticket as read:', id, e)
        }
    }, [id])

    useEffect(() => {
        const abortController = new AbortController()

        fetch(`/api/tickets/${id}`, { signal: abortController.signal })
            .then(r => {
                if (!r.ok) throw new Error('Failed to fetch ticket')
                return r.json()
            })
            .then(d => {
                if (abortController.signal.aborted) return
                setTicket(d.ticket)
                markAsRead()
            })
            .catch(err => {
                if (err.name === 'AbortError') return
                console.error(err)
                toast.error('Failed to load ticket')
                setTicket(null)
            })
            .finally(() => {
                if (!abortController.signal.aborted) {
                    setLoading(false)
                }
            })

        return () => abortController.abort()
    }, [id, markAsRead])

    useEffect(() => {
        if (!id) return;
        
        const pusherClient = getPusherClient()
        if (!pusherClient) return;

        const channel = pusherClient.subscribe(`ticket_${id}`)
        
        channel.bind('new-message', (newMessage: Message) => {
            if (newMessage.sender === 'ADMIN') {
                playPop()
                markAsRead()
            }
            setTicket(prev => {
                if (!prev) return prev;
                // Stable deduplication using seconds-precision timestamp
                const stableTime = newMessage.createdAt ? Math.floor(new Date(newMessage.createdAt).getTime() / 1000) : Math.floor(Date.now() / 1000);
                const identifier = newMessage.id || `${newMessage.sender}-${stableTime}-${newMessage.message}`;
                
                const exists = prev.messages.some(m => {
                    if (m.id && newMessage.id) return m.id === newMessage.id;
                    const mTime = m.createdAt ? Math.floor(new Date(m.createdAt).getTime() / 1000) : 0;
                    const mId = m.id || `${m.sender}-${mTime}-${m.message}`;
                    return mId === identifier;
                });
                if (exists) return prev;
                return { ...prev, messages: [...prev.messages, newMessage] }
            })
        })

        channel.bind('messages-read', (data: { reader: string }) => {
            if (data.reader === 'ADMIN') {
                setTicket(prev => {
                    if (!prev) return prev;
                    return {
                        ...prev,
                        messages: prev.messages.map(m => m.sender === 'USER' ? { ...m, isRead: true } : m)
                    }
                })
            }
        })

        channel.bind('ticket-updated', (data: { status: string }) => {
            setTicket(prev => prev ? { ...prev, status: data.status } : prev)
        })

        return () => {
            channel.unbind_all()
            pusherClient.unsubscribe(`ticket_${id}`)
        }
    }, [id, markAsRead])

    const handleSend = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!message.trim()) return

        setSending(true)
        try {
            const res = await fetch(`/api/tickets/${id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error)
            
            setTicket(prev => {
                if (!prev) return prev;
                if (data?.message && Array.isArray(prev.messages)) {
                    const newMessage = data.message;
                    // Stable deduplication using seconds-precision timestamp
                    const stableTime = newMessage.createdAt ? Math.floor(new Date(newMessage.createdAt).getTime() / 1000) : Math.floor(Date.now() / 1000);
                    const identifier = newMessage.id || `${newMessage.sender}-${stableTime}-${newMessage.message}`;
                    
                    const exists = prev.messages.some(m => {
                        if (m.id && newMessage.id) return m.id === newMessage.id;
                        const mTime = m.createdAt ? Math.floor(new Date(m.createdAt).getTime() / 1000) : 0;
                        const mId = m.id || `${m.sender}-${mTime}-${m.message}`;
                        return mId === identifier;
                    });
                    if (exists) return prev;
                    
                    return {
                        ...prev,
                        messages: [...prev.messages, newMessage]
                    }
                }
                return prev;
            })
            
            setMessage('')
            toast.success('Message sent!')
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed')
        } finally {
            setSending(false)
        }
    }

    if (loading) return <div className="loading-page"><div className="spinner" /></div>
    if (!ticket) return <div className="empty-state"><p>Ticket not found</p></div>

    return (
        <div className="animate-fade-in">
            <Link href="/dashboard/support" style={{
                display: 'inline-flex', alignItems: 'center', gap: 8,
                color: 'var(--text-secondary)', textDecoration: 'none', marginBottom: 16, fontSize: 14,
            }}>
                <ArrowLeft size={16} /> Back to Support
            </Link>

            <div className="page-header">
                <h1>{ticket.subject}</h1>
                <span className={`badge badge-${ticket.status === 'OPEN' ? 'success' : ticket.status === 'PENDING' ? 'warning' : 'danger'}`}>
                    {ticket.status}
                </span>
            </div>

            {/* Messages */}
            <div className="card" style={{ marginBottom: 16, maxHeight: 500, overflow: 'auto' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {ticket.messages.map(msg => (
                        <div key={msg.id} style={{
                            display: 'flex', justifyContent: msg.sender === 'ADMIN' ? 'flex-start' : 'flex-end',
                        }}>
                            <div style={{
                                maxWidth: '75%', padding: '10px 14px', borderRadius: 12,
                                background: msg.sender === 'ADMIN' ? 'var(--bg-secondary)' : 'rgba(124,58,237,0.06)',
                                border: `1px solid ${msg.sender === 'ADMIN' ? 'var(--border-color)' : 'rgba(124,58,237,0.15)'}`,
                            }}>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 4, fontWeight: 600 }}>
                                    {msg.sender === 'ADMIN' ? '🛡️ Admin' : 'You'}
                                </div>
                                <div style={{ fontSize: 14, lineHeight: 1.6 }}>{msg.message}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 4 }}>
                                    {new Date(msg.createdAt).toLocaleString()}
                                    {msg.sender === 'USER' && (
                                        msg.isRead 
                                            ? <CheckCheck size={14} style={{ color: '#34B7F1' }} /> 
                                            : <Check size={14} />
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                    <div ref={messagesEndRef} />
                </div>
            </div>

            {ticket.status !== 'CLOSED' && (
                <form onSubmit={handleSend} className="card" style={{ display: 'flex', gap: 12 }}>
                    <input className="input" value={message} onChange={e => setMessage(e.target.value)} placeholder="Type your message..." required style={{ flex: 1 }} />
                    <button type="submit" className="btn btn-primary" disabled={sending}>
                        {sending ? <span className="spinner" /> : <Send size={16} />}
                    </button>
                </form>
            )}
        </div>
    )
}
