import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import jsQR from 'jsqr';
import api from '@/lib/api';
import { queryKeys } from '@/api/queryKeys';
import { formatMoneyCompact } from '@fastfood/utils';
import { Icon } from '@/components/Icon';
import toast from 'react-hot-toast';

interface RiderPreview {
  userId: string;
  name: string;
  phone?: string | null;
  unsettledCashPaisa: number;
  fixedSalaryPaisa: number;
  totalDeliveries: number;
}

interface SettleResult {
  userId: string;
  settledAmountPaisa: number;
  unsettledCashPaisa: number;
  alreadySettled: boolean;
}

interface ScanSettlementDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ScanSettlementDialog({ isOpen, onClose }: ScanSettlementDialogProps) {
  const qc = useQueryClient();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const [stage, setStage] = useState<'scan' | 'preview' | 'done'>('scan');
  const [token, setToken] = useState('');
  const [preview, setPreview] = useState<RiderPreview | null>(null);
  const [result, setResult] = useState<SettleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manual, setManual] = useState('');
  const [busy, setBusy] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const resolveToken = useCallback(
    async (raw: string) => {
      const value = raw.trim();
      if (!value || busyRef.current) return;
      busyRef.current = true;
      stopCamera();
      setToken(value);
      setError(null);
      setStage('preview');
      setBusy(true);
      try {
        const { data } = await api.post('/riders/settlement-qr/preview', { token: value });
        setPreview(data);
      } catch (err: any) {
        setPreview(null);
        setStage('scan');
        setError(err?.response?.data?.message || 'Could not read this QR code');
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [stopCamera],
  );

  // Reset every time the dialog is opened, and release the camera when closed.
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }
    busyRef.current = false;
    setStage('scan');
    setToken('');
    setPreview(null);
    setResult(null);
    setError(null);
    setCameraError(null);
    setManual('');
    setBusy(false);
  }, [isOpen, stopCamera]);

  useEffect(() => {
    if (!isOpen || stage !== 'scan' || cameraError) return;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera is not available in this browser. Paste the QR text below instead.');
      return;
    }

    let cancelled = false;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');

    const start = async () => {
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false,
          });
        } catch {
          // Desktop webcams often reject the rear-camera constraint; retry with any camera.
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => undefined);

        const scan = () => {
          if (cancelled) return;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(image.data, image.width, image.height, {
                inversionAttempts: 'attemptBoth',
              });
              if (code?.data) {
                void resolveToken(code.data);
                return;
              }
            }
          }
          rafRef.current = requestAnimationFrame(scan);
        };
        scan();
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera permission was denied or no camera was found. Paste the QR text below instead.',
          );
        }
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, stage, cameraError, resolveToken, stopCamera]);

  if (!isOpen) return null;

  const handleClose = () => {
    stopCamera();
    onClose();
  };

  const scanAgain = () => {
    stopCamera();
    busyRef.current = false;
    setStage('scan');
    setToken('');
    setPreview(null);
    setResult(null);
    setError(null);
    setCameraError(null);
    setManual('');
    setBusy(false);
  };

  const confirmSettle = async () => {
    if (!preview || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.post<SettleResult>('/riders/settlement-qr/settle', { token });
      setResult(data);
      setStage('done');
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['riders', 'settlements'] });
      if (data.alreadySettled) {
        toast('No cash to settle — balance is already clear');
      } else {
        toast.success(
          `Settled ${formatMoneyCompact(data.settledAmountPaisa)} for ${preview.name}`,
        );
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Settlement failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--bg-overlay)',
        zIndex: 'var(--z-dialog)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-4)',
      }}
      onClick={handleClose}
    >
      <div
        className="card animate-fade-in"
        style={{
          width: '100%',
          maxWidth: 440,
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 'var(--space-6)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 'var(--r-md)',
                background: 'var(--chip-bg)',
                color: 'var(--action-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Icon name="qr" size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: 'var(--text)' }}>
                Scan Rider Settlement QR
              </h2>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                Point the camera at the rider&apos;s Salary screen
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleClose}
            aria-label="Close"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        {stage === 'scan' && (
          <>
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '4 / 3',
                borderRadius: 'var(--r-md)',
                overflow: 'hidden',
                background: '#000',
                border: '1px solid var(--border)',
              }}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              {!cameraError && (
                <div
                  style={{
                    position: 'absolute',
                    inset: '18%',
                    border: '2px solid rgba(255,255,255,0.85)',
                    borderRadius: 12,
                    pointerEvents: 'none',
                  }}
                />
              )}
              {busy && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background: 'rgba(0,0,0,0.55)',
                    color: '#fff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  Reading QR…
                </div>
              )}
            </div>

            {cameraError && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                {cameraError}
              </div>
            )}

            <div className="input-group">
              <label className="label" htmlFor="settlement-qr-manual">
                Or paste QR code text
              </label>
              <input
                id="settlement-qr-manual"
                className="input"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="Paste the rider's QR code"
                autoComplete="off"
                spellCheck={false}
              />
            </div>

            {error && (
              <div style={{ fontSize: 13, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void resolveToken(manual)}
              disabled={!manual.trim() || busy}
              style={{ fontWeight: 700 }}
            >
              Use Code
            </button>
            <div style={{ fontSize: 12, color: 'var(--text-subtle)', marginTop: -6 }}>
              Ask the rider to open Salary → Cash Settlement QR.
            </div>
          </>
        )}

        {stage === 'preview' && (
          <>
            {!preview ? (
              <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                Verifying QR…
              </div>
            ) : (
              <>
                <div
                  style={{
                    background: 'var(--bg-sunken)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--r-md)',
                    padding: 'var(--space-4)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
                        {preview.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {preview.phone || 'No phone'}
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'right' }}>
                      {preview.totalDeliveries} deliveries
                    </div>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'baseline',
                      borderTop: '1px solid var(--border)',
                      paddingTop: 10,
                    }}
                  >
                    <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Cash to collect</span>
                    <span
                      style={{
                        fontSize: 24,
                        fontWeight: 800,
                        color: preview.unsettledCashPaisa > 0 ? 'var(--warning)' : 'var(--text)',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatMoneyCompact(preview.unsettledCashPaisa)}
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  Confirm the name matches the rider handing over cash. Confirming settles the full
                  balance above — no amount entry needed.
                </div>

                {error && (
                  <div style={{ fontSize: 13, color: 'var(--danger)', fontWeight: 600 }}>{error}</div>
                )}

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void confirmSettle()}
                  disabled={busy || preview.unsettledCashPaisa <= 0}
                  style={{ fontWeight: 700 }}
                >
                  {busy
                    ? 'Settling…'
                    : preview.unsettledCashPaisa > 0
                      ? `Cash received — settle ${formatMoneyCompact(preview.unsettledCashPaisa)}`
                      : 'Nothing to collect'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={scanAgain}
                  disabled={busy}
                >
                  Scan a different rider
                </button>
              </>
            )}
          </>
        )}

        {stage === 'done' && result && (
          <>
            <div style={{ textAlign: 'center', padding: '8px 0' }}>
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  background: 'var(--success-soft, var(--chip-bg))',
                  color: 'var(--success)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 10,
                }}
              >
                <Icon name="check" size={28} />
              </div>
              <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>
                {result.alreadySettled ? 'Already settled' : 'Cash settled'}
              </div>
              {!result.alreadySettled && (
                <div
                  style={{
                    fontSize: 30,
                    fontWeight: 800,
                    color: 'var(--success)',
                    fontVariantNumeric: 'tabular-nums',
                    marginTop: 4,
                  }}
                >
                  {formatMoneyCompact(result.settledAmountPaisa)}
                </div>
              )}
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>
                {result.alreadySettled
                  ? `${preview?.name ?? 'This rider'} has no outstanding cash right now.`
                  : `${preview?.name ?? 'Rider'} now has ${formatMoneyCompact(result.unsettledCashPaisa)} left in hand.`}
              </div>
            </div>

            <button type="button" className="btn btn-primary" onClick={scanAgain} style={{ fontWeight: 700 }}>
              Scan next rider
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleClose}>
              Done
            </button>
          </>
        )}
      </div>
    </div>
  );
}
