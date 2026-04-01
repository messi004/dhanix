export const dynamic = "force-dynamic";

import { NextResponse } from 'next/server'
import prisma from '@/lib/prisma'
import { hashPassword, signToken, generateReferralCode } from '@/lib/auth'
import { isDuplicateFace } from '@/lib/face'
import { registerSchema } from '@/lib/validations'
import { sendWelcomeEmail } from '@/lib/email'

const FACE_DUPLICATE_THRESHOLD = 0.55;
const FACE_CHECK_BATCH_SIZE = 100;

export async function POST(request: Request) {
    try {
        const body = await request.json()
        const parsed = registerSchema.safeParse(body)

        if (!parsed.success) {
            return NextResponse.json(
                { error: parsed.error.issues[0].message },
                { status: 400 }
            )
        }

        const { email, password, referralCode, faceDescriptors, consentForBiometrics } = parsed.data

        if (faceDescriptors && faceDescriptors.length > 0 && !consentForBiometrics) {
            return NextResponse.json(
                { error: 'Biometric consent is required when providing face data.' },
                { status: 400 }
            )
        }

        // Check OTP verification
        const verifiedOtp = await prisma.otp.findFirst({
            where: {
                email,
                verified: true,
                expiresAt: { gt: new Date(Date.now() - 30 * 60 * 1000) }, // verified within last 30 min
            },
            orderBy: { createdAt: 'desc' },
        })

        if (!verifiedOtp) {
            return NextResponse.json(
                { error: 'Email not verified. Please verify your email with OTP first.' },
                { status: 400 }
            )
        }

        // Check if user exists
        const existingUser = await prisma.user.findUnique({ where: { email } })
        if (existingUser) {
            return NextResponse.json(
                { error: 'Email already registered' },
                { status: 400 }
            )
        }

        // Check for duplicate face if descriptors provided
        if (faceDescriptors && faceDescriptors.length > 0) {
            let skip = 0;
            let hasMore = true;

            while (hasMore) {
                const verifiedUsers = await (prisma.user as any).findMany({
                    where: { faceVerified: true },
                    select: { id: true, faceDescriptors: true },
                    take: FACE_CHECK_BATCH_SIZE,
                    skip: skip,
                })

                if (verifiedUsers.length === 0) {
                    hasMore = false;
                    break;
                }

                for (const u of verifiedUsers) {
                    if (u.faceDescriptors) {
                        const existing = u.faceDescriptors as number[][]
                        if (isDuplicateFace(faceDescriptors, existing, FACE_DUPLICATE_THRESHOLD)) {
                            return NextResponse.json(
                                { 
                                    error: 'Face already registered with another account.',
                                    errorCode: 'FACE_DUPLICATE'
                                },
                                { status: 400 }
                            )
                        }
                    }
                }

                skip += FACE_CHECK_BATCH_SIZE;
                if (verifiedUsers.length < FACE_CHECK_BATCH_SIZE) hasMore = false;
            }
        }

        // Validate referral code if provided
        let referrerId: string | null = null
        if (referralCode) {
            const referrer = await prisma.user.findUnique({
                where: { referralCode },
            })
            if (!referrer) {
                return NextResponse.json(
                    { error: 'Invalid referral code' },
                    { status: 400 }
                )
            }
            referrerId = referrer.id
        }

        // Generate unique referral code
        let newReferralCode = generateReferralCode()
        while (await prisma.user.findUnique({ where: { referralCode: newReferralCode } })) {
            newReferralCode = generateReferralCode()
        }

        const hashedPassword = await hashPassword(password)

        // Create user with wallet
        const user = await prisma.user.create({
            data: {
                email,
                password: hashedPassword,
                referralCode: newReferralCode,
                referredBy: referrerId,
                wallet: {
                    create: {
                        balance: 0,
                    },
                },
                // @ts-ignore
                faceDescriptors: faceDescriptors || undefined,
                // @ts-ignore
                faceVerified: !!faceDescriptors && faceDescriptors.length > 0,
            },
            select: {
                id: true,
                email: true,
                role: true,
                referralCode: true,
            },
        })

        // Cleanup OTPs for this email
        await prisma.otp.deleteMany({ where: { email } })

        // Send Welcome Email asynchronously
        sendWelcomeEmail(email).catch(err => console.error("Failed to send welcome email:", err))

        const token = signToken({
            userId: user.id,
            email: user.email,
            role: user.role,
        })

        const response = NextResponse.json({
            message: 'Registration successful',
            user,
        })

        response.cookies.set('auth-token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 7 * 24 * 60 * 60, // 7 days
            path: '/',
        })

        return response
    } catch (error) {
        console.error('Registration error:', error)
        return NextResponse.json(
            { error: 'Internal server error' },
            { status: 500 }
        )
    }
}
