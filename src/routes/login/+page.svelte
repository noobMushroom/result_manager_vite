<script>
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { loginWithGoogle } from '#lib/firebase/auth.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';

	let error = $state('');
	let signingIn = $state(false);

	$effect(() => {
		if (!$authLoading && $currentUser) {
			goto(resolve('/'));
		}
	});

	async function login() {
		error = '';
		signingIn = true;
		try {
			await loginWithGoogle();
		} catch (err) {
			console.error(err);
			error = err?.message || 'Could not sign in. Please try again.';
		} finally {
			signingIn = false;
		}
	}
</script>

<svelte:head>
	<title>Sign in · Result Manager</title>
</svelte:head>

<div
	class="relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10 [scheme:dark] sm:px-6"
>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/25 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-fuchsia-500/20 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -bottom-32 left-1/3 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl"
	></div>

	<div class="relative w-full max-w-md">
		<div
			class="overflow-hidden rounded-3xl border border-white/10 bg-slate-900/80 shadow-2xl shadow-indigo-950/60 backdrop-blur-xl"
		>
			<div class="h-1.5 w-full bg-linear-to-r from-indigo-500 via-fuchsia-500 to-cyan-400"></div>

			<div class="p-7 sm:p-9">
				<div
					class="flex size-14 items-center justify-center rounded-2xl bg-linear-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-fuchsia-500/25"
				>
					<svg
						class="h-7 w-7 text-white"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M22 10 12 5 2 10l10 5 10-5Z" />
						<path d="M6 12v5c3 2 9 2 12 0v-5" />
						<path d="M22 10v6" />
					</svg>
				</div>

				<p class="mt-6 text-xs font-semibold tracking-[0.2em] text-fuchsia-400 uppercase">
					Result Manager
				</p>
				<h1 class="mt-1.5 text-2xl font-bold tracking-tight text-white sm:text-3xl">
					Welcome back
				</h1>
				<p class="mt-2 text-sm text-slate-400">Sign in to manage students, classes and results.</p>

				{#if $authLoading || $currentUser}
					<div
						role="status"
						class="mt-8 flex items-center justify-center gap-3 py-4 text-sm text-slate-300"
					>
						<span
							class="size-4 animate-spin rounded-full border-2 border-fuchsia-400/30 border-t-fuchsia-400"
						></span>
						{$currentUser ? 'Taking you to your dashboard...' : 'Checking your session...'}
					</div>
				{:else}
					{#if error}
						<div
							role="alert"
							class="mt-6 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200"
						>
							{error}
						</div>
					{/if}

					<button
						type="button"
						onclick={login}
						disabled={signingIn}
						class="mt-8 flex w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-5 py-3.5 text-sm font-semibold text-slate-900 shadow-lg shadow-black/20 transition hover:bg-slate-100 focus:ring-2 focus:ring-fuchsia-400/60 focus:ring-offset-2 focus:ring-offset-slate-900 focus:outline-none active:scale-[0.98] disabled:opacity-60"
					>
						<svg class="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
							<path
								fill="#4285F4"
								d="M23.52 12.27c0-.82-.07-1.6-.21-2.36H12v4.47h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.59-5.15 3.59-8.73Z"
							/>
							<path
								fill="#34A853"
								d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
							/>
							<path
								fill="#FBBC05"
								d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z"
							/>
							<path
								fill="#EA4335"
								d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44A11.97 11.97 0 0 0 12 0 12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z"
							/>
						</svg>
						{signingIn ? 'Signing in...' : 'Continue with Google'}
					</button>

					<p class="mt-6 text-center text-xs text-slate-500">
						Use your school Google account to continue.
					</p>
				{/if}
			</div>
		</div>
	</div>
</div>
