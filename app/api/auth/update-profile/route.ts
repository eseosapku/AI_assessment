import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import bcrypt from 'bcryptjs'
import { normalizeCountry, countryToDb } from '@/lib/countries'
import { normalizeClassName } from '@/lib/student-class'
import { mapAuthUser } from '@/lib/auth-user'

const EMAIL_PASSWORD_MESSAGE = 'Enter your current password to change your email.'

function normalizeStudentId(value: unknown) {
    const trimmed = String(value ?? '').trim()
    return trimmed ? trimmed.toUpperCase() : null
}

function normalizeEmail(value: unknown) {
    return String(value ?? '').trim().toLowerCase()
}

function isValidEmail(value: string) {
    return /^\S+@\S+\.\S+$/.test(value)
}

function parseSubjects(input: unknown): string[] | null {
    if (input == null) return null
    if (Array.isArray(input)) {
        const cleaned = input
            .map(subject => String(subject ?? '').trim())
            .filter(Boolean)
        return cleaned.length ? cleaned : []
    }

    const asString = String(input).trim()
    if (!asString) return []

    return asString
        .split(',')
        .map(subject => subject.trim())
        .filter(Boolean)
}

export async function POST(request: NextRequest) {
    try {
        const body = await request.json()

        const userId = String(body.userId ?? '').trim()
        const studentId = normalizeStudentId(body.studentId)
        const name = String(body.name ?? '').trim()
        const hasEmailUpdate = Object.prototype.hasOwnProperty.call(body, 'email')
        const email = hasEmailUpdate ? normalizeEmail(body.email) : ''
        const hasClassUpdate = Object.prototype.hasOwnProperty.call(body, 'className') || Object.prototype.hasOwnProperty.call(body, 'class')
        const className = normalizeClassName(String(body.className ?? body.class ?? ''))
        const subjects = parseSubjects(body.subjects)
        const currentPassword = String(body.currentPassword ?? '')
        const newPassword = String(body.newPassword ?? '')
        const confirmPassword = String(body.confirmPassword ?? '')

        if (!userId && !studentId) {
            return NextResponse.json({ error: 'User ID or student ID is required' }, { status: 400 })
        }


        if (hasEmailUpdate && !isValidEmail(email)) {
            return NextResponse.json({ error: 'Enter a valid email address' }, { status: 400 })
        }

        const hasCurriculum = Object.prototype.hasOwnProperty.call(body, 'curriculum')
        if (hasCurriculum && body.curriculum !== null && ![0, 1, 2].includes(body.curriculum as number)) {
            return NextResponse.json({ error: 'Choose a valid curriculum' }, { status: 400 })
        }

        const userResult = userId
            ? await db.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [userId])
            : await db.query('SELECT * FROM users WHERE student_id = $1 LIMIT 1', [studentId])
        const userData = userResult.rows[0]

        if (!userData) {
            return NextResponse.json({ error: 'User not found' }, { status: 404 })
        }

        const updatePayload: Record<string, unknown> = {}
        const emailChanging = hasEmailUpdate
            && email !== String(userData.email ?? '').trim().toLowerCase()

        if (emailChanging) {
            // Anyone who knows a student ID could otherwise swap the email and
            // take the account over through "forgot password".
            const canVerify = userData.auth_provider !== 'google' && Boolean(userData.password_hash)
            const passwordOk = canVerify && Boolean(currentPassword)
                && await bcrypt.compare(currentPassword, userData.password_hash)
            if (!passwordOk) {
                return NextResponse.json({ error: EMAIL_PASSWORD_MESSAGE }, { status: 403 })
            }
        }

        if (hasEmailUpdate) {
            const duplicate = await db.query(
                'SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2 LIMIT 1',
                [email, userData.id],
            )
            if (duplicate.rows[0]) {
                return NextResponse.json({ error: 'That email is already used by another account' }, { status: 409 })
            }
            updatePayload.email = email
        }

        if (Object.prototype.hasOwnProperty.call(body, 'name')) {
            if (!name) {
                return NextResponse.json({ error: 'Name cannot be empty' }, { status: 400 })
            }
            updatePayload.name = name
        }

        if (hasClassUpdate) {
            if (!className) {
                return NextResponse.json({ error: 'Class cannot be empty' }, { status: 400 })
            }
            updatePayload.class = className
        }

        if (hasCurriculum) {
            updatePayload.curriculum = body.curriculum
        }

        if (subjects !== null) {
            updatePayload.subjects = subjects
        }

        if (Object.prototype.hasOwnProperty.call(body, 'country')) {
            updatePayload.country = countryToDb(normalizeCountry(body.country))
        }

        if (Object.prototype.hasOwnProperty.call(body, 'universityCourse') || Object.prototype.hasOwnProperty.call(body, 'universityYear')) {
            const uc = String(body.universityCourse ?? '').trim()
            const uy = Number(body.universityYear) || null
            if (uc) updatePayload.university_course = uc
            if (uy) updatePayload.university_year = uy
            if (uc && uy) updatePayload.class = `${uc} · Year ${uy}`
        }

        // currentPassword alone with an email change is just the proof for that change.
        const wantsPasswordChange = Boolean(newPassword || confirmPassword || (currentPassword && !emailChanging))

        if (wantsPasswordChange) {
            if (!currentPassword || !newPassword) {
                return NextResponse.json(
                    { error: 'Current password and new password are required' },
                    { status: 400 }
                )
            }

            if (newPassword.length < 6) {
                return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 })
            }

            if (confirmPassword && newPassword !== confirmPassword) {
                return NextResponse.json({ error: 'Passwords do not match' }, { status: 400 })
            }

            const isValidPassword = await bcrypt.compare(currentPassword, userData.password_hash)
            if (!isValidPassword) {
                return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 })
            }

            updatePayload.password_hash = await bcrypt.hash(newPassword, 10)
        }

        if (!Object.keys(updatePayload).length) {
            return NextResponse.json({ error: 'No updates provided' }, { status: 400 })
        }

        const columnMap: Record<string, string> = {
            name: 'name',
            email: 'email',
            class: 'class',
            subjects: 'subjects',
            country: 'country',
            password_hash: 'password_hash',
            university_course: 'university_course',
            university_year: 'university_year',
            curriculum: 'curriculum',
        }

        const buildUpdate = (skipCurriculum: boolean) => {
            const setClauses: string[] = []
            const values: unknown[] = [userData.id]
            let paramIndex = 2
            for (const [key, value] of Object.entries(updatePayload)) {
                const column = columnMap[key]
                if (!column) continue
                if (skipCurriculum && key === 'curriculum') continue
                setClauses.push(`${column} = $${paramIndex}`)
                values.push(value)
                paramIndex += 1
            }
            setClauses.push('updated_at = NOW()')
            return {
                sql: `UPDATE users SET ${setClauses.join(', ')} WHERE id = $1 RETURNING *`,
                values,
            }
        }

        let updateResult
        try {
            const attempt = buildUpdate(false)
            updateResult = await db.query(attempt.sql, attempt.values)
        } catch (error) {
            // 42703: users.curriculum is missing on an older database. Save the rest.
            if ((error as { code?: string })?.code === '42703' && hasCurriculum) {
                const attempt = buildUpdate(true)
                updateResult = await db.query(attempt.sql, attempt.values)
            } else {
                throw error
            }
        }
        const updatedUser = updateResult.rows[0]

        if (!updatedUser) {
            return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
        }

        const user = mapAuthUser(updatedUser)

        return NextResponse.json({ success: true, user, message: 'Profile updated successfully' })
    } catch (error) {
        console.error('Update profile error:', error)
        if ((error as { code?: string })?.code === '23505') {
            return NextResponse.json({ error: 'That email is already used by another account' }, { status: 409 })
        }
        return NextResponse.json({ error: 'Failed to update profile' }, { status: 500 })
    }
}
