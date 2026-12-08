'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/components/AuthProvider'
import { BORROWED_CLASS_KEY, defaultClassFor, normalizeClassName, type ClassChoice } from '@/lib/student-class'

function readBorrowed(): ClassChoice | null {
  try {
    const raw = window.sessionStorage.getItem(BORROWED_CLASS_KEY)
    if (!raw) return null
    const v = JSON.parse(raw)
    if (typeof v?.className === 'string' && typeof v?.curriculum === 'number') {
      return { className: normalizeClassName(v.className), curriculum: v.curriculum }
    }
  } catch {
    /* unreadable: treat as not borrowed */
  }
  return null
}

export function useActiveClass() {
  const { user, updateProfile } = useAuth()
  // Read sessionStorage only after mount so the server render and first client render match.
  const [borrowedChoice, setBorrowedChoice] = useState<ClassChoice | null>(null)

  useEffect(() => {
    setBorrowedChoice(readBorrowed())
  }, [])

  const saved = useMemo<ClassChoice>(
    () =>
      defaultClassFor({
        class: user?.class,
        country: user?.country,
        curriculum: (user as { curriculum?: number | null } | null)?.curriculum ?? null,
      }),
    [user],
  )

  const borrow = useCallback((c: ClassChoice) => {
    const choice = { className: normalizeClassName(c.className), curriculum: c.curriculum }
    try {
      window.sessionStorage.setItem(BORROWED_CLASS_KEY, JSON.stringify(choice))
    } catch {
      /* storage blocked: still borrow for this page */
    }
    setBorrowedChoice(choice)
  }, [])

  const clearBorrow = useCallback(() => {
    try {
      window.sessionStorage.removeItem(BORROWED_CLASS_KEY)
    } catch {
      /* ignore */
    }
    setBorrowedChoice(null)
  }, [])

  const makeMine = useCallback(
    async (c: ClassChoice, opts?: { signal?: AbortSignal }) => {
      const payload = { className: normalizeClassName(c.className), curriculum: c.curriculum }
      await (opts ? updateProfile(payload, opts) : updateProfile(payload))
      clearBorrow()
    },
    [updateProfile, clearBorrow],
  )

  return {
    saved,
    active: borrowedChoice ?? saved,
    borrowed: borrowedChoice !== null,
    borrow,
    clearBorrow,
    makeMine,
  }
}
