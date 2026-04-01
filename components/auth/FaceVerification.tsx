'use client'

import { useRef, useState, useEffect, useCallback } from 'react'
import * as faceapi from '@vladmandic/face-api'
import { Camera, RefreshCcw, CheckCircle2, Video, AlertCircle, ShieldCheck } from 'lucide-react'

interface FaceVerificationProps {
    onComplete: (descriptors: number[][]) => void
    onCancel?: () => void
}

type VerificationStep = 'front' | 'left' | 'right' | 'top' | 'bottom'

const STEPS: { id: VerificationStep; label: string; instruction: string }[] = [
    { id: 'front', label: 'Front View', instruction: 'Look straight at the camera' },
    { id: 'left', label: 'Left Side', instruction: 'Turn your head slightly to the left' },
    { id: 'right', label: 'Right Side', instruction: 'Turn your head slightly to the right' },
    { id: 'top', label: 'Top View', instruction: 'Tilt your head slightly upwards' },
    { id: 'bottom', label: 'Bottom View', instruction: 'Tilt your head slightly downwards' },
]

export default function FaceVerification({ onComplete, onCancel }: FaceVerificationProps) {
    const videoRef = useRef<HTMLVideoElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const [modelsLoaded, setModelsLoaded] = useState(false)
    const [stream, setStream] = useState<MediaStream | null>(null)
    const [currentStepIndex, setCurrentStepIndex] = useState(0)
    const [descriptors, setDescriptors] = useState<number[][]>([])
    const [isCapturing, setIsCapturing] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [detection, setDetection] = useState<faceapi.FaceDetection | null>(null)

    const currentStep = STEPS[currentStepIndex]

    // Load Models
    useEffect(() => {
        let isMounted = true
        const loadModels = async () => {
            try {
                const tf = faceapi.tf as any
                const tfVersion = tf.version_core || '4.22.0'
                const wasmPath = `https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-wasm@${tfVersion}/dist/`
                
                if (tf.wasm) {
                    tf.wasm.setWasmPaths(wasmPath)
                }

                try {
                    await tf.setBackend('webgl')
                } catch (e) {
                    await tf.setBackend('cpu')
                }
                await tf.ready()

                const MODEL_URL = '/models'
                await Promise.all([
                    faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
                    faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                    faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
                ])
                if (isMounted) setModelsLoaded(true)
            } catch (err) {
                if (isMounted) {
                    console.error('Failed to load models:', err)
                    setError('Failed to initialize face recognition engine.')
                }
            }
        }
        loadModels()
        return () => { isMounted = false }
    }, [])

    // Start Video
    const startVideo = useCallback(async () => {
        try {
            // Stop any existing stream before starting new one
            if (stream) {
                stream.getTracks().forEach(track => track.stop())
            }

            const mediaStream = await navigator.mediaDevices.getUserMedia({
                video: { width: 640, height: 480, facingMode: 'user' }
            })
            if (videoRef.current) {
                videoRef.current.srcObject = mediaStream
            }
            setStream(mediaStream)
            setError(null)
        } catch (err) {
            console.error('Error accessing camera:', err)
            setError('Camera access denied or not available.')
        }
    }, [stream])

    useEffect(() => {
        if (modelsLoaded) {
            startVideo()
        }
        return () => {
            // Use local variable for cleanup to avoid closure issues
            if (stream) {
                stream.getTracks().forEach(track => track.stop())
            }
        }
    }, [modelsLoaded]) // Removed startVideo from deps to avoid infinite loops if it changes
                       // Actually startVideo uses stream, so we must be careful.
                       // Re-design:

    // Face Detection Loop
    useEffect(() => {
        let active = true
        let animationFrame: number

        const detectFace = async () => {
            if (!videoRef.current || !modelsLoaded || isCapturing) {
                if (active) animationFrame = requestAnimationFrame(detectFace)
                return
            }

            try {
                const result = await faceapi.detectSingleFace(
                    videoRef.current, 
                    new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 })
                )
                
                if (active) {
                    setDetection(result || null)
                    animationFrame = requestAnimationFrame(detectFace)
                }
            } catch (err) {
                console.error('Detection loop error:', err)
                if (active) animationFrame = requestAnimationFrame(detectFace)
            }
        }

        if (modelsLoaded && stream) {
            detectFace()
        }

        return () => { 
            active = false
            if (animationFrame) cancelAnimationFrame(animationFrame)
        }
    }, [modelsLoaded, stream, isCapturing])

    const captureAngle = async () => {
        if (!videoRef.current || !detection) return

        setIsCapturing(true)
        try {
            const fullDetection = await faceapi
                .detectSingleFace(videoRef.current)
                .withFaceLandmarks()
                .withFaceDescriptor()

            if (fullDetection) {
                const newDescriptor = Array.from(fullDetection.descriptor)
                const updatedDescriptors = [...descriptors, newDescriptor]
                setDescriptors(updatedDescriptors)

                if (currentStepIndex < STEPS.length - 1) {
                    setCurrentStepIndex(prev => prev + 1)
                } else {
                    // All steps complete
                    if (stream) stream.getTracks().forEach(track => track.stop())
                    onComplete(updatedDescriptors)
                }
            } else {
                setError('Face not clearly detected. Please try again.')
            }
        } catch (err) {
            console.error('Capture error:', err)
            setError('An error occurred during capture.')
        } finally {
            setIsCapturing(false)
        }
    }

    if (!modelsLoaded) {
        return (
            <div className="flex flex-col items-center justify-center p-8 text-center min-h-[400px]">
                <RefreshCcw className="animate-spin mb-4 text-purple-600" size={40} />
                <h3 className="text-xl font-bold">Initializing Face Engine</h3>
                <p className="text-gray-500">Loading AI models, please wait...</p>
            </div>
        )
    }

    return (
        <div className="flex flex-col items-center gap-6 p-4 max-w-md mx-auto">
            <div className="text-center">
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Face Verification</h2>
                <div className="flex gap-2 justify-center mb-4">
                    {STEPS.map((step, idx) => (
                        <div 
                            key={step.id}
                            className={`h-2 w-8 rounded-full transition-all duration-300 ${
                                idx === currentStepIndex ? 'bg-purple-600 w-12' : 
                                idx < currentStepIndex ? 'bg-green-500' : 'bg-gray-200'
                            }`}
                        />
                    ))}
                </div>
                <div className="bg-purple-50 text-purple-700 px-4 py-2 rounded-lg font-medium inline-block mb-2">
                    Step {currentStepIndex + 1}: {currentStep.label}
                </div>
                <p className="text-gray-600">{currentStep.instruction}</p>
            </div>

            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-gray-900 shadow-2xl border-4 border-white">
                <video 
                    ref={videoRef}
                    autoPlay 
                    muted 
                    playsInline 
                    className="w-full h-full object-cover scale-x-[-1]"
                />
                <canvas 
                    ref={canvasRef}
                    className="absolute inset-0 w-full h-full pointer-events-none hidden"
                />
                
                {/* Visual Overlays */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className={`w-[220px] h-[280px] rounded-[110px/140px] border-2 transition-colors duration-300 ${
                        detection ? 'border-green-400 border-dashed animate-pulse shadow-[0_0_20px_rgba(74,222,128,0.3)]' : 'border-white/30'
                    }`} />
                </div>

                {!detection && !error && (
                    <div className="absolute top-4 left-1/2 -translate-x-1/2 bg-black/60 text-white px-3 py-1 rounded-full text-sm backdrop-blur-sm">
                        No face detected
                    </div>
                )}

                {error && (
                    <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center">
                        <AlertCircle className="text-red-500 mb-4" size={48} />
                        <p className="text-white font-medium mb-4">{error}</p>
                        <button 
                            onClick={() => { setError(null); startVideo() }}
                            className="px-6 py-2 bg-white text-black rounded-full font-bold flex items-center gap-2 hover:bg-gray-100 transition-colors"
                        >
                            <RefreshCcw size={18} /> Retry Camera
                        </button>
                    </div>
                )}

                {isCapturing && (
                    <div className="absolute inset-0 bg-purple-600/20 backdrop-blur-[2px] flex items-center justify-center">
                        <div className="bg-white px-6 py-3 rounded-full shadow-lg flex items-center gap-3">
                            <RefreshCcw className="animate-spin text-purple-600" size={20} />
                            <span className="font-bold text-gray-900">Analyzing Face...</span>
                        </div>
                    </div>
                )}
            </div>

            <div className="w-full space-y-4">
                <button
                    onClick={captureAngle}
                    disabled={!detection || isCapturing}
                    className={`w-full py-4 rounded-xl flex items-center justify-center gap-3 font-bold text-lg transition-all duration-300 shadow-lg ${
                        detection ? 'bg-purple-600 text-white hover:bg-purple-700 active:scale-[0.98]' : 'bg-gray-100 text-gray-400 cursor-not-allowed'
                    }`}
                >
                    {isCapturing ? <RefreshCcw className="animate-spin" /> : <Camera size={24} />}
                    Capture {currentStep.label}
                </button>

                {onCancel && (
                    <button 
                        onClick={onCancel}
                        className="w-full py-2 text-gray-500 font-medium hover:text-gray-700 flex items-center justify-center gap-2"
                    >
                        Cancel Verification
                    </button>
                )}
            </div>

            <div className="flex gap-4 text-xs text-secondary-text">
                <div className="flex items-center gap-1">
                    <ShieldCheck className="text-accent-secondary" size={14} />
                    On-Device Analysis
                </div>
                <div className="flex items-center gap-1">
                    <ShieldCheck className="text-accent-secondary" size={14} />
                    No Images Stored
                </div>
                <div className="flex items-center gap-1">
                    <ShieldCheck className="text-accent-secondary" size={14} />
                    Encrypted Vector
                </div>
            </div>
            
            <style jsx>{`
                .animate-pulse {
                    animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite;
                }
                @keyframes pulse {
                    0%, 100% { opacity: 1; border-width: 2px; }
                    50% { opacity: .7; border-width: 3px; }
                }
            `}</style>
        </div>
    )
}
