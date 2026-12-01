/**
 * Phones: the panels (journey, case studies, the surf session) are bottom sheets. This lets you pull one
 * down by its top bar to close it, like a native sheet: it follows the finger, and on release either
 * slides away (far enough, or a quick flick) or springs back. Touch / pen only — the mouse has buttons.
 */
const PHONE = '(max-width: 760px)'

export function dragToClose(sheet: HTMLElement, grip: HTMLElement, close: () => void): () => void {
  let y0 = 0, t0 = 0, dy = 0, id = -1
  const set = (v: string, anim: boolean) => {
    sheet.style.transition = anim ? 'transform .38s cubic-bezier(.2,.8,.2,1)' : 'none'
    sheet.style.transform = v
  }
  const down = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || !matchMedia(PHONE).matches) return
    if ((e.target as Element).closest('button, a, input')) return // the bar's own buttons stay buttons
    id = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0
    grip.setPointerCapture(id)
    sheet.style.animation = 'none' // an opening animation would fight the finger
  }
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return
    dy = Math.max(0, e.clientY - y0)
    set(`translateY(${dy}px)`, false)
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== id) return
    id = -1
    const v = dy / Math.max(1, performance.now() - t0) // px per ms
    if (dy > 110 || (dy > 24 && v > 0.55)) {
      set('translateY(100%)', true)
      setTimeout(() => { close(); sheet.style.transform = ''; sheet.style.transition = ''; sheet.style.animation = '' }, 360)
    } else {
      set('', true)
      setTimeout(() => { sheet.style.transition = ''; sheet.style.animation = '' }, 400)
    }
  }
  grip.addEventListener('pointerdown', down)
  grip.addEventListener('pointermove', move)
  grip.addEventListener('pointerup', up)
  grip.addEventListener('pointercancel', up)
  return () => {
    grip.removeEventListener('pointerdown', down); grip.removeEventListener('pointermove', move)
    grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up)
  }
}
