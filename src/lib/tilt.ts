/**
 * Phones: tilting the phone moves the camera a little, like the mouse does on desktop.
 * deviceorientation gives the tilt; we take the way the phone is held when it starts as "neutral",
 * let that neutral drift slowly (you change how you hold it), and map ±22° to −1 … 1.
 * Android: no permission needed. iOS 13+: needs a permission, asked only from a tap (see needsPermission).
 */
type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }

/** iOS: the tilt has to be unlocked by a tap on our own button. */
// (Chrome also exposes requestPermission now, but resolves it by itself: only Apple's touch devices really ask)
export const tiltNeedsPermission = () =>
  typeof DeviceOrientationEvent !== 'undefined' && typeof (DeviceOrientationEvent as OrientationCtor).requestPermission === 'function'
  && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

/** Call from a click handler (iOS). Resolves true if the tilt can be used. */
export async function askTilt(): Promise<boolean> {
  try { return (await (DeviceOrientationEvent as OrientationCtor).requestPermission!()) === 'granted' } catch { return false }
}

export function startTilt(cb: (x: number, y: number) => void): () => void {
  let bx: number | null = null, by = 0
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  const on = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return
    // landscape phones: the axes swap
    const land = Math.abs((screen.orientation?.angle ?? 0) % 180) === 90
    const gx = land ? e.beta : e.gamma, gy = land ? -e.gamma : e.beta
    if (bx === null) { bx = gx; by = gy }
    bx += (gx - bx) * 0.004; by += (gy - by) * 0.004 // the neutral pose follows you, slowly
    cb(clamp((gx - bx) / 22), clamp((gy - by) / 22))
  }
  addEventListener('deviceorientation', on)
  return () => removeEventListener('deviceorientation', on)
}
