'use client'

import { useEffect, useState, useCallback } from 'react'
import { Wallet as WalletIcon } from 'lucide-react'
import Link from 'next/link'
import { getPusherClient } from '@/lib/pusher-client'

export default function WalletPage() {
    const [balance, setBalance] = useState('0')
    const [loading, setLoading] = useState(true)
    const [userId, setUserId] = useState<string | null>(null)

    const [error, setError] = useState<string | null>(null)

    const fetchWalletData = useCallback(() => {
        fetch('/api/wallet')
            .then(r => {
                if (!r.ok) throw new Error('Failed to fetch wallet data')
                return r.json()
            })
            .then(d => {
                setBalance(d.balance)
                setError(null)
            })
            .catch(err => {
                console.error('Wallet fetch error:', err)
                setError('Failed to load wallet balance')
            })
            .finally(() => setLoading(false))
    }, [])

    useEffect(() => {
        // Initial fetch
        fetchWalletData()

        // Get user for channel
        fetch('/api/auth/me')
            .then(r => {
                if (!r.ok) throw new Error('Failed to fetch user session')
                return r.json()
            })
            .then(d => {
                if (d.user?.id) {
                    setUserId(d.user.id)
                }
            })
            .catch(err => {
                console.error('Auth fetch error:', err)
            })
    }, [fetchWalletData])

    useEffect(() => {
        if (!userId) return

        const pusherClient = getPusherClient()
        if (!pusherClient) return

        const channelName = `private-user_updates_${userId}`
        const channel = pusherClient.subscribe(channelName)

        channel.bind('pusher:subscription_error', (status: any) => {
            console.error('Pusher subscription error:', status)
        })

        channel.bind('wallet-update', () => {
            console.log('[Wallet] Wallet update received, refetching...')
            fetchWalletData()
        })

        return () => {
            channel.unbind_all()
            pusherClient.unsubscribe(channelName)
        }
    }, [userId, fetchWalletData])

    if (loading) return <div className="loading-page"><div className="spinner" /></div>

    return (
        <div className="animate-fade-in">
            <div className="page-header"><h1>Wallet</h1></div>

            <div className="card" style={{
                textAlign: 'center', padding: 48,
                background: 'linear-gradient(135deg, rgba(124,58,237,0.04), rgba(167,139,250,0.04))',
                border: '1px solid rgba(124,58,237,0.15)',
            }}>
                <WalletIcon size={48} style={{ color: 'var(--accent-secondary)', marginBottom: 16 }} />
                <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 1 }}>Available Balance</div>
                {error ? (
                    <div style={{ color: 'var(--danger)', fontSize: 14 }}>{error}</div>
                ) : (() => {
                    const num = parseFloat(balance)
                    const display = Number.isFinite(num) ? num.toFixed(2) : "0.00"
                    return (
                        <div className="wallet-balance" style={{ fontSize: 48, fontWeight: 900, letterSpacing: -2, marginBottom: 8 }}>
                            ${display}
                        </div>
                    )
                })()}
                <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 32 }}>USDT BEP20</div>

                <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <Link href="/dashboard/deposit" className="btn btn-primary">Deposit</Link>
                    <Link href="/dashboard/withdraw" className="btn btn-secondary">Withdraw</Link>
                    <Link href="/dashboard/transfer" className="btn btn-secondary">Transfer</Link>
                    <Link href="/dashboard/pools" className="btn btn-secondary">Create Pool</Link>
                </div>
            </div>
        </div>
    )
}
