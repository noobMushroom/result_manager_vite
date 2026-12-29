<script>
	import { resolve } from '$app/paths';
	import { logout } from '#lib/firebase/auth.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';
	import { getAssignedClasses, getCurrentUserProfile, isAdminRole } from '#lib/firebase/users.js';

	let profile = $state(null);
	let profileLoading = $state(false);
	let error = $state('');

	$effect(() => {
		if ($authLoading) return;
		const user = $currentUser;
		if (!user) {
			profile = null;
			profileLoading = false;
			return;
		}
		let active = true;
		profileLoading = true;
		getCurrentUserProfile(user)
			.then((result) => {
				if (active) {
					profile = result;
					profileLoading = false;
				}
			})
			.catch((err) => {
				console.error(err);
				if (active) {
					profile = null;
					profileLoading = false;
				}
			});
		return () => {
			active = false;
		};
	});

	let isAdmin = $derived(isAdminRole(profile?.role));
	let hasRole = $derived(Boolean(String(profile?.role ?? '').trim()));
	let needsRole = $derived(Boolean($currentUser && !$authLoading && !profileLoading && !hasRole));
	let assignedClasses = $derived(isAdmin ? null : getAssignedClasses(profile));
	let displayName = $derived(
		profile?.name ||
			profile?.displayName ||
			profile?.fullName ||
			$currentUser?.displayName ||
			($currentUser?.email ? $currentUser.email.split('@')[0] : '')
	);

	async function signout() {
		error = '';
		try {
			await logout();
		} catch (err) {
			console.error(err);
			error = err?.message || 'Could not sign out. Please try again.';
		}
	}
</script>

<svelte:head>
	<title>Home · Result Manager</title>
</svelte:head>

<div class="relative min-h-dvh overflow-hidden px-4 py-10 sm:px-6 lg:py-14">
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-fuchsia-500/15 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -bottom-32 left-1/3 h-96 w-96 rounded-full bg-cyan-500/10 blur-3xl"
	></div>

	<div class="relative mx-auto max-w-5xl">
		{#if needsRole}
			<p
				class="rounded-2xl border border-white/10 bg-slate-900/75 px-6 py-10 text-center text-sm text-slate-200 backdrop-blur-xl sm:text-base"
			>
				Welcome — contact Deepak Chandra at
				<a
					href="mailto:chandradeepak017@gmail.com"
					class="font-medium text-fuchsia-300 underline decoration-fuchsia-400/50 underline-offset-4 transition hover:text-fuchsia-200"
				>
					chandradeepak017@gmail.com
				</a>
				to get your role.
			</p>
		{:else}
			{#if error}
				<div
					role="alert"
					class="mb-6 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-3.5 text-sm text-rose-200"
				>
					{error}
				</div>
			{/if}

			<section
				class="relative overflow-hidden rounded-3xl border border-white/10 bg-slate-900/75 p-7 backdrop-blur-xl sm:p-10"
			>
				<div
					aria-hidden="true"
					class="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-linear-to-br from-fuchsia-500/25 to-indigo-500/25 blur-2xl"
				></div>
				<div class="relative">
					<div class="flex flex-wrap items-center gap-2">
						<span
							class="rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-fuchsia-200 uppercase"
						>
							Result Manager
						</span>
						{#if $currentUser}
							<span
								class="rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wider uppercase {isAdmin
									? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
									: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200'}"
							>
								{isAdmin ? 'Admin' : 'Teacher'}
							</span>
						{/if}
					</div>

					<h1
						class="mt-5 bg-linear-to-r from-white via-indigo-100 to-fuchsia-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl lg:text-5xl"
					>
						{#if $authLoading || profileLoading}
							Loading your workspace...
						{:else if $currentUser}
							Welcome back{displayName ? `, ${displayName}` : ''}
						{:else}
							Welcome to Result Manager
						{/if}
					</h1>

					<p class="mt-3 max-w-2xl text-sm leading-relaxed text-slate-400 sm:text-base">
						{#if $currentUser}
							{#if isAdmin}
								You have full access to every student record, class and result.
							{:else}
								Manage the students in your assigned classes and their results in one place.
							{/if}
						{:else}
							Sign in with your school account to manage students, classes and results.
						{/if}
					</p>

					<div class="mt-7 flex flex-wrap items-center gap-3">
						{#if $currentUser}
							<a
								href={resolve('/students')}
								class="inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500 focus:ring-2 focus:ring-fuchsia-400/50 focus:ring-offset-2 focus:ring-offset-slate-900 focus:outline-none active:scale-[0.98]"
							>
								View Students
							</a>
							<a
								href={resolve('/results/bulk')}
								class="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none active:scale-[0.98]"
							>
								Bulk Print Class
							</a>
							<a
								href={resolve('/students/register')}
								class="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none active:scale-[0.98]"
							>
								Register Student
							</a>
							<button
								type="button"
								onclick={signout}
								class="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-5 py-2.5 text-sm font-medium text-rose-200 transition hover:border-rose-400/50 hover:bg-rose-500/20 focus:ring-2 focus:ring-rose-400/50 focus:outline-none active:scale-[0.98]"
							>
								Sign out
							</button>
						{:else}
							<a
								href={resolve('/login')}
								class="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none active:scale-[0.98]"
							>
								Sign in
							</a>
						{/if}
					</div>
				</div>
			</section>

			<section class="mt-8">
				<h2 class="mb-4 text-xs font-semibold tracking-[0.2em] text-slate-400 uppercase">
					Quick Links
				</h2>
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{#if $currentUser}
						<a
							href={resolve('/students')}
							class="group rounded-2xl border border-indigo-400/20 bg-slate-900/70 p-6 backdrop-blur-xl transition hover:border-indigo-400/50 hover:bg-slate-900/90 hover:shadow-xl hover:shadow-indigo-950/30"
						>
							<div
								class="flex size-11 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-950/50"
							>
								<svg
									class="h-5 w-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
									<circle cx="9" cy="7" r="4" />
									<path d="M22 21v-2a4 4 0 0 0-3-3.87" />
									<path d="M16 3.13a4 4 0 0 1 0 7.75" />
								</svg>
							</div>
							<h3 class="mt-4 text-base font-semibold text-white">Student Directory</h3>
							<p class="mt-1.5 text-sm text-slate-400">
								Search, filter and open student profiles and results.
							</p>
							<span
								class="mt-4 inline-flex items-center gap-1 text-xs font-medium text-indigo-300 transition group-hover:translate-x-0.5"
							>
								Open directory &rarr;
							</span>
						</a>

						<a
							href={resolve('/students/register')}
							class="group rounded-2xl border border-fuchsia-400/20 bg-slate-900/70 p-6 backdrop-blur-xl transition hover:border-fuchsia-400/50 hover:bg-slate-900/90 hover:shadow-xl hover:shadow-fuchsia-950/30"
						>
							<div
								class="flex size-11 items-center justify-center rounded-xl bg-linear-to-br from-fuchsia-500 to-pink-600 text-white shadow-lg shadow-fuchsia-950/50"
							>
								<svg
									class="h-5 w-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
									<circle cx="9" cy="7" r="4" />
									<path d="M19 8v6M16 11h6" />
								</svg>
							</div>
							<h3 class="mt-4 text-base font-semibold text-white">Register a Student</h3>
							<p class="mt-1.5 text-sm text-slate-400">
								Add a new student with class, section and parent details.
							</p>
							<span
								class="mt-4 inline-flex items-center gap-1 text-xs font-medium text-fuchsia-300 transition group-hover:translate-x-0.5"
							>
								Open form &rarr;
							</span>
						</a>
					{/if}

					{#if $currentUser}
						<button
							type="button"
							onclick={signout}
							class="group rounded-2xl border border-amber-400/20 bg-slate-900/70 p-6 text-left backdrop-blur-xl transition hover:border-amber-400/50 hover:bg-slate-900/90 hover:shadow-xl hover:shadow-amber-950/20"
						>
							<div
								class="flex size-11 items-center justify-center rounded-xl bg-linear-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-950/50"
							>
								<svg
									class="h-5 w-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
									<path d="m16 17 5-5-5-5" />
									<path d="M21 12H9" />
								</svg>
							</div>
							<h3 class="mt-4 text-base font-semibold text-white">Sign Out</h3>
							<p class="mt-1.5 text-sm text-slate-400">
								Signed in as {$currentUser.email || 'your account'}.
							</p>
							<span
								class="mt-4 inline-flex items-center gap-1 text-xs font-medium text-amber-300 transition group-hover:translate-x-0.5"
							>
								End session &rarr;
							</span>
						</button>
					{:else}
						<a
							href={resolve('/login')}
							class="group rounded-2xl border border-amber-400/20 bg-slate-900/70 p-6 backdrop-blur-xl transition hover:border-amber-400/50 hover:bg-slate-900/90 hover:shadow-xl hover:shadow-amber-950/20"
						>
							<div
								class="flex size-11 items-center justify-center rounded-xl bg-linear-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-amber-950/50"
							>
								<svg
									class="h-5 w-5"
									viewBox="0 0 24 24"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
									<path d="m10 17 5-5-5-5" />
									<path d="M15 12H3" />
								</svg>
							</div>
							<h3 class="mt-4 text-base font-semibold text-white">Sign In</h3>
							<p class="mt-1.5 text-sm text-slate-400">
								Use your school Google account to access your classes.
							</p>
							<span
								class="mt-4 inline-flex items-center gap-1 text-xs font-medium text-amber-300 transition group-hover:translate-x-0.5"
							>
								Go to login &rarr;
							</span>
						</a>
					{/if}
				</div>
			</section>

			{#if $currentUser && !$authLoading && !profileLoading}
				<section
					class="mt-6 rounded-2xl border border-white/10 bg-slate-900/70 p-6 backdrop-blur-xl"
				>
					<div class="flex flex-wrap items-center justify-between gap-3">
						<div>
							<h2 class="text-sm font-semibold text-white">Your Access</h2>
							<p class="mt-0.5 text-xs text-slate-400">
								{#if $currentUser.email}
									{$currentUser.email}
								{/if}
							</p>
						</div>
						<span
							class="rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wider uppercase {isAdmin
								? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
								: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200'}"
						>
							{isAdmin ? 'All classes' : 'Assigned teacher'}
						</span>
					</div>

					<div class="mt-4 flex flex-wrap gap-2">
						{#if isAdmin}
							<span
								class="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300"
							>
								Full access to all classes and students
							</span>
						{:else if assignedClasses && assignedClasses.length > 0}
							{#each assignedClasses as classKey (classKey)}
								<span
									class="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-200"
								>
									Class {classKey}
								</span>
							{/each}
						{:else}
							<span
								class="rounded-full border border-rose-400/30 bg-rose-500/10 px-3 py-1 text-xs text-rose-200"
							>
								No classes assigned yet — contact an administrator.
							</span>
						{/if}
					</div>
				</section>
			{/if}
		{/if}
	</div>
</div>
