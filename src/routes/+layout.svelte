<script>
	import './layout.css';
	import favicon from '#lib/assets/favicon.svg';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { logout, subscribeToAuth } from '#lib/firebase/auth.js';
	import { currentUser, authLoading } from '#lib/firebase/auth_store.js';

	let { children } = $props();

	onMount(() => {
		const unsubscribe = subscribeToAuth((user) => {
			currentUser.set(user);
			authLoading.set(false);
		});

		return unsubscribe;
	});

	let error = $state('');

	async function signout() {
		try {
			await logout();
		} catch (err) {
			error = err.message;
		}
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<div
	class="min-h-dvh bg-slate-950 text-slate-100 [scheme:dark] print:min-h-0 print:bg-white print:text-slate-900"
>
	<nav class="border-b border-white/10 bg-slate-950/80 backdrop-blur-xl print:hidden">
		<div class="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
			<div class="flex items-center gap-6">
				<a
					href={resolve('/')}
					class="flex items-center gap-2.5 text-sm font-semibold text-white transition hover:text-fuchsia-200"
				>
					<span
						class="flex size-8 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-fuchsia-500 shadow-lg shadow-violet-600/25"
					>
						<svg
							class="h-4 w-4 text-white"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M22 10 12 5 2 10l10 5 10-5Z" />
							<path d="M6 12v5c3 2 9 2 12 0v-5" />
						</svg>
					</span>
					Result Manager
				</a>
				<div class="hidden items-center gap-1 sm:flex">
					<a
						href={resolve('/')}
						class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
					>
						Home
					</a>
					<a
						href={resolve('/students')}
						class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
					>
						Students
					</a>
					<a
						href={resolve('/results/bulk')}
						class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
					>
						Bulk Print
					</a>
					<a
						href={resolve('/students/register')}
						class="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/5 hover:text-white"
					>
						Register
					</a>
				</div>
			</div>

			{#if $currentUser}
				<div class="flex items-center gap-3">
					<span class="hidden max-w-48 truncate text-xs text-slate-400 md:inline">
						{$currentUser.email}
					</span>
					<button
						type="button"
						onclick={signout}
						class="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none active:scale-[0.98]"
					>
						Sign out
					</button>
				</div>
			{:else if !$authLoading}
				<a
					href={resolve('/login')}
					class="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
				>
					Sign in
				</a>
			{/if}
		</div>
		{#if error}
			<p class="px-4 pb-2 text-xs text-rose-400 sm:px-6">{error}</p>
		{/if}
	</nav>

	{@render children()}
</div>
