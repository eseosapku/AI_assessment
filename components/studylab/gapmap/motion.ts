import { prefersReducedMotion } from '@/lib/studylab/motionPresets'

/** True when motion should be skipped: the device asks for it, or the app's own setting does. */
export function calm(): boolean {
  if (prefersReducedMotion()) return true
  try {
    return typeof document !== 'undefined' && document.documentElement.dataset.a11yMotion === 'reduced'
  } catch {
    return false
  }
}
