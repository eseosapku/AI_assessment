'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { hasSeenDemo } from '@/lib/studylab/demoGate'
import { useAuth } from '@/components/AuthProvider'
import { Kana } from '@/components/studylab/kana/Kana'
import { HubAsk, type HubFill } from '@/components/studylab/hub/HubAsk'
import { HubList, HubSwitches, type HubNotes } from '@/components/studylab/hub/HubLessons'
import { HubBackdrop } from '@/components/studylab/hub/HubBackdrop'
import { openLessons, type HubPanel } from '@/components/studylab/hub/hubModel'
import type { HubLesson } from '@/lib/studylab/hubLessons'
import type { PersonaSnapshot, WeakArea } from '@/lib/studylab/persona'
import { openLearnSpace as openSpaceInTab } from '@/lib/studylab/openSpace'
import ProductTour from '@/components/studio/ProductTour'
import s from '@/components/studylab/hub/hub.module.css'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * LearnSpace's home: one box ("Teach me about ___"), what a student can bring
 * (notes to learn from, homework to do), and the switches under them, each
 * opening one list. A calm picture sits behind it all.
 */
export default function StudyLabHub() {
  const router = useRouter()
  const { user, isLoading } = useAuth()
  const [lessons, setLessons] = useState<HubLesson[]>([])
  const [loading, setLoading] = useState(true)
  const [warning, setWarning] = useState<string | null>(null)
  // A failed load used to look exactly like an empty account: "Start your
  // first LearnSpace", to a student whose lessons were all still there.
  const [loadFailed, setLoadFailed] = useState(false)
  // Read after mount: hasSeenDemo touches localStorage.
  const [demoSeen, setDemoSeen] = useState(true)
  useEffect(() => setDemoSeen(hasSeenDemo()), [])
  // Arriving from a weak subject on Progress. The subject is already filled so
  // the student only has to name the topic.
  const [seedSubject, setSeedSubject] = useState('')
  const [fill, setFill] = useState<HubFill | null>(null)
  const [panel, setPanel] = useState<HubPanel | null>(null)
  const [persona, setPersona] = useState<PersonaSnapshot | null>(null)
  const [personaLoading, setPersonaLoading] = useState(true)
  const [personaFailed, setPersonaFailed] = useState(false)
  const [notes, setNotes] = useState<HubNotes[]>([])
  const [notesLoading, setNotesLoading] = useState(true)
  const [notesFailed, setNotesFailed] = useState(false)
  const [now, setNow] = useState(() => new Date())

  // ?study=<subject> lands on the question straight away, so "Study this" on a
  // weak subject arrives at the thing that teaches it rather than at a list.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const subject = new URLSearchParams(window.location.search).get('study')
    if (!subject) return
    setSeedSubject(subject)
    // Clear it so a refresh, or a back-navigation, does not ask again.
    window.history.replaceState({}, '', window.location.pathname)
  }, [])

  const load = useCallback(async ({ quiet = false }: { quiet?: boolean } = {}) => {
    if (!user?.id || !UUID_RE.test(user.id)) {
      setLessons([])
      setLoading(false)
      return
    }
    if (!quiet) {
      setLoading(true)
      setLoadFailed(false)
    }
    try {
      const res = await fetch(`/api/studylab?user_id=${encodeURIComponent(user.id)}`)
      const json = await res.json().catch(() => null)
      if (!res.ok || !json) throw new Error('load failed')
      setLessons(json.data ?? [])
      setWarning(json.warning ?? null)
      setLoadFailed(false)
      setNow(new Date())
    } catch {
      // A quiet refresh that fails leaves what is on screen alone.
      if (!quiet) setLoadFailed(true)
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [user])

  const loadPersona = useCallback(async () => {
    if (!user?.id || !UUID_RE.test(user.id)) {
      setPersona(null)
      setPersonaLoading(false)
      return
    }
    setPersonaLoading(true)
    setPersonaFailed(false)
    try {
      const res = await fetch(`/api/studylab/persona?user_id=${encodeURIComponent(user.id)}`)
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error('persona failed')
      setPersona(json?.data ?? null)
    } catch {
      setPersona(null)
      setPersonaFailed(true)
    } finally {
      setPersonaLoading(false)
    }
  }, [user])

  const loadNotes = useCallback(async () => {
    if (!user?.id || !UUID_RE.test(user.id)) return setNotesLoading(false)
    setNotesFailed(false)
    try {
      const res = await fetch(`/api/studylab/documents?user_id=${encodeURIComponent(user.id)}`)
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error('notes failed')
      setNotes(json?.data ?? [])
    } catch {
      setNotesFailed(true)
    } finally {
      setNotesLoading(false)
    }
  }, [user])

  useEffect(() => {
    if (user) {
      void load()
      void loadPersona()
      void loadNotes()
    }
  }, [user, load, loadPersona, loadNotes])

  // A lesson opens in its own tab, so coming back here is coming back from it:
  // Continue has to say where they have got to now, not where they were.
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') void load({ quiet: true })
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [load])

  const closePanel = useCallback(() => {
    const open = panel
    setPanel(null)
    // Back to the switch that opened it, for a keyboard user.
    if (open) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-hub-switch="${open}"]`)?.focus())
  }, [panel])

  useEffect(() => {
    if (!panel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) closePanel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [panel, closePanel])

  const counts = useMemo(() => ({
    gaps: persona?.weakAreas.length ?? 0,
    continue: openLessons(lessons).length,
    notes: notes.length,
  }), [persona, lessons, notes])

  if (isLoading || !user) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-ss-accent" />
      </div>
    )
  }

  const openLesson = (id: string) => openSpaceInTab(id, router)

  const created = (id: string) => {
    openLesson(id)
    void load({ quiet: true })
  }

  const pickGap = (area: WeakArea) => {
    setPanel(null)
    setFill({ topic: area.label, gap: area, at: Date.now() })
  }

  const ask = (topic: string, subject?: string) => {
    setPanel(null)
    setFill({ topic, subject, at: Date.now() })
  }

  return (
    <div className={s.root}>
      <HubBackdrop />
      <section className={s.hero} aria-labelledby="hub-title">
        <div className={s.head}>
          <span className={s.perch}>
            <Kana pose="open" look={{ x: 0.45, y: 0.7 }} size={86} />
          </span>
          <h1 id="hub-title" className={s.title}>LearnSpace</h1>
        </div>

        <HubAsk userId={user.id} seedSubject={seedSubject} fill={fill} onCreated={created} />

        <HubSwitches panel={panel} counts={counts} onToggle={(k) => setPanel((open) => (open === k ? null : k))} />

        {panel ? (
          <HubList
            key={panel}
            panel={panel}
            now={now}
            data={{
              lessons,
              lessonsLoading: loading,
              lessonsFailed: loadFailed,
              retryLessons: () => void load(),
              persona,
              personaLoading,
              personaFailed,
              retryPersona: () => void loadPersona(),
              newStudent: !loading && !loadFailed && lessons.length === 0,
              demoSeen,
              notes,
              notesLoading,
              notesFailed,
              retryNotes: () => { setNotesLoading(true); void loadNotes() },
            }}
            onClose={closePanel}
            onPickGap={pickGap}
            onOpen={openLesson}
            onAsk={ask}
          />
        ) : loadFailed && lessons.length === 0 ? (
          <div className={s.fail} role="alert">
            <span><b>Couldn’t load your lessons.</b> They’re safe. You can still start a new one.</span>
            <button type="button" className={s.lnk} onClick={() => void load()}>Try again</button>
          </div>
        ) : null}

        {warning && <p className={s.say} role="status">{warning}</p>}
      </section>

      <ProductTour id="learnspace" />
    </div>
  )
}
