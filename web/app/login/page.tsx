'use client'

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { normalizeRole, roleWorkspace } from '@/lib/auth/roles'

function parseSafeRelativeDestination(value: string | null) {
	if (!value || !value.startsWith('/') || value.startsWith('//')) return null
	if (value.includes('\\')) return null
	if (/[\u0000-\u001f\u007f]/.test(value)) return null

	try {
		decodeURI(value)
		const rawPath = value.split(/[?#]/, 1)[0]
		if (/%(?:2f|5c)/i.test(rawPath)) return null

		const rawSegments = rawPath.split('/')
		for (const rawSegment of rawSegments) {
			const decodedSegment = decodeURIComponent(rawSegment)
			if (decodedSegment === '.' || decodedSegment === '..') return null
		}

		const url = new URL(value, 'http://robertos-place.local')
		if (url.origin !== 'http://robertos-place.local') return null
		const decodedPath = decodeURIComponent(url.pathname)
		if (decodedPath.includes('\\') || /[\u0000-\u001f\u007f]/.test(decodedPath)) return null
		return {
			pathname: url.pathname,
			destination: `${url.pathname}${url.search}${url.hash}`,
		}
	} catch {
		return null
	}
}

function isExactWorkspacePath(pathname: string, workspace: '/administrator' | '/manager' | '/inventory' | '/client') {
	return pathname === workspace || pathname.startsWith(`${workspace}/`)
}

function destinationForRole(value: string | null, role: 'administrator' | 'manager' | 'inventory' | 'client') {
	const fallback = roleWorkspace(role)
	const parsed = parseSafeRelativeDestination(value)
	if (!parsed) return fallback

	let suffix = ''
	if (parsed.pathname === '/profile' || parsed.pathname.startsWith('/profile/')) {
		if (role !== 'client') return fallback
		suffix = parsed.pathname.slice('/profile'.length)
		return `/client${suffix}${parsed.destination.slice(parsed.pathname.length)}`
	}

	if (parsed.pathname === '/admin' || parsed.pathname.startsWith('/admin/')) {
		if (role !== 'administrator') return fallback
		suffix = parsed.pathname.slice('/admin'.length)
		return `/administrator${suffix}${parsed.destination.slice(parsed.pathname.length)}`
	}

	if (role === 'administrator' && isExactWorkspacePath(parsed.pathname, '/administrator')) return parsed.destination
	if (role === 'manager' && isExactWorkspacePath(parsed.pathname, '/manager')) return parsed.destination
	if (role === 'inventory' && isExactWorkspacePath(parsed.pathname, '/inventory')) return parsed.destination
	if (role === 'client' && isExactWorkspacePath(parsed.pathname, '/client')) return parsed.destination

	return fallback
}

function LoginForm() {
	const [email, setEmail] = useState('')
	const [password, setPassword] = useState('')
	const [error, setError] = useState('')
	const [loading, setLoading] = useState(false)
	const router = useRouter()
	const searchParams = useSearchParams()

	const submit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault()
		setLoading(true)
		setError('')

		try {
			const supabase = createClient()
			const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
			if (signInError || !data.user) {
				setError(signInError?.message || 'We could not verify your account. Please try again.')
				return
			}

			const { data: profile, error: profileError } = await supabase
				.from('profiles')
				.select('role')
				.eq('id', data.user.id)
				.single()

			const role = normalizeRole(profile?.role)
			if (profileError || !role) {
				await supabase.auth.signOut()
				setError('We could not verify your account access. Please try again or contact the venue.')
				return
			}

			const requested = searchParams.get('next')
			const destination = destinationForRole(requested, role)

			router.replace(destination)
			router.refresh()
		} catch {
			setError('Sign in is temporarily unavailable. Please try again.')
		} finally {
			setLoading(false)
		}
	}

	return (
		<section className="content-section login-section">
			<div className="login-panel">
				<p className="eyebrow">WELCOME BACK</p>
				<h1 className="page-title">Sign in</h1>
				<p className="portal-description">Sign in to access the workspace assigned to your account.</p>
				<form onSubmit={submit}>
					<div className="field">
						<label htmlFor="email">Email address</label>
						<input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
					</div>
					<div className="field">
						<label htmlFor="password">Password</label>
						<input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
					</div>
					{error ? <p className="form-error" role="alert">{error}</p> : null}
					<button className="primary login-submit" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
				</form>
				<p className="login-register">New here? <a href="/register">Create a client account</a></p>
			</div>
		</section>
	)
}

export default function Login() {
	return (
		<Suspense fallback={<section className="content-section login-section"><div className="login-panel"><p>Loading sign-in…</p></div></section>}>
			<LoginForm />
		</Suspense>
	)
}
