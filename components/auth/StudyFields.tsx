'use client'

import { COUNTRY_GROUP_LABELS, COUNTRY_LIST, classOptionsForCountry, getCountryMeta, type CountryCode } from '@/lib/countries'
import { getUniversityCourseNames, getUniversityYearLabel, getUniversityYearsForCourse } from '@/lib/university-curriculum'
import { Choice, Field, s } from './parts'

export type Role = 'student' | 'teacher'
export type Level = 'school' | 'university'

export interface Study {
  role: Role
  level: Level
  country: CountryCode
  className: string
  uniCourse: string
  uniYear: number | ''
}

/** Who you are and what you study: shared by sign-up and by finishing a Google sign-up. */
export default function StudyFields({ v, set, chooseRole = true }: { v: Study; set: (p: Partial<Study>) => void; chooseRole?: boolean }) {
  const isUni = v.role === 'student' && v.level === 'university'
  const years = v.uniCourse ? getUniversityYearsForCourse(v.uniCourse) : []
  const groups = (['international', 'africa'] as const).map((g) => [g, COUNTRY_LIST.filter((c) => c.group === g)] as const)

  return (
    <>
      {chooseRole && (
        <Choice<Role> label="I’m a" value={v.role} options={[['student', 'Student'], ['teacher', 'Teacher']]} onChange={(role) => set({ role })} />
      )}
      {v.role === 'student' && (
        <Choice<Level>
          label="I study at"
          value={v.level}
          options={[['school', 'School'], ['university', 'University']]}
          onChange={(level) => set({ level })}
        />
      )}

      {isUni ? (
        <>
          <Field id="uniCourse" label="Course" hint="University is a pilot: quizzes, lessons and revision matched to your course.">
            <select
              id="uniCourse"
              className={s.input}
              value={v.uniCourse}
              onChange={(e) => set({ uniCourse: e.target.value, uniYear: '' })}
              aria-describedby="uniCourse-hint"
              required
            >
              <option value="" disabled>Pick your course</option>
              {getUniversityCourseNames().map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
          {v.uniCourse && (
            <Field id="uniYear" label="Year">
              <select id="uniYear" className={s.input} value={v.uniYear} onChange={(e) => set({ uniYear: Number(e.target.value) })} required>
                <option value="" disabled>Pick your year</option>
                {years.map((y) => (
                  <option key={y} value={y}>{getUniversityYearLabel(v.uniCourse, y)}</option>
                ))}
              </select>
            </Field>
          )}
        </>
      ) : (
        <Field id="country" label="Country" hint={getCountryMeta(v.country).curriculumNote}>
          <select
            id="country"
            className={s.input}
            value={v.country}
            onChange={(e) => set({ country: e.target.value as CountryCode, className: '' })}
            aria-describedby="country-hint"
          >
            {groups.map(([g, list]) => (
              <optgroup key={g} label={COUNTRY_GROUP_LABELS[g]}>
                {list.map((c) => (
                  <option key={c.code} value={c.code}>{c.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
      )}

      {v.role === 'student' && !isUni && (
        <Field id="className" label="Class">
          <select id="className" className={s.input} value={v.className} onChange={(e) => set({ className: e.target.value })} required>
            <option value="" disabled>Pick your class</option>
            {classOptionsForCountry(v.country).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
            {v.country === 'RW' && (
              <>
                <option value="College Freshman">College Freshman</option>
                <option value="College Sophomore">College Sophomore</option>
                <option value="College Junior">College Junior</option>
                <option value="College Senior">College Senior</option>
              </>
            )}
          </select>
        </Field>
      )}
    </>
  )
}

/** The class string the server stores, and the one problem to show if something is missing. */
export function studyClass(v: Study): { className: string; problem?: string } {
  if (v.role === 'teacher') return { className: 'Teacher' }
  if (v.level === 'university') {
    if (!v.uniCourse || !v.uniYear) return { className: '', problem: 'Pick your course and year.' }
    return { className: `${v.uniCourse} · Year ${v.uniYear}` }
  }
  if (!v.className) return { className: '', problem: 'Pick your class.' }
  return { className: v.className }
}
