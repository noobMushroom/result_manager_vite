<script>
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { getStudentById, getStudentsByClasses } from '#lib/firebase/students.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';
	import { getAssignedClasses, getCurrentUserProfile, isAdminRole } from '#lib/firebase/users.js';
	import { formatResultError, getResultsByClasses } from '#lib/firebase/results.js';
	import { sortStudents } from '#lib/utils/grade.js';
	import { computeClassRanks } from '#lib/utils/class_ranks.js';
	import { getClassResultConfig } from '#lib/utils/result_config.js';
	import { loadStoredDraft } from '#lib/utils/result_draft.js';
	import ResultEntryForm from '#lib/components/ResultEntryForm.svelte';

	let student = $state(null);
	let loading = $state(true);
	let error = $state('');
	let allowed = $state(false);

	let classmates = $state([]);
	let classmatesLoading = $state(false);
	let classmatesError = $state('');
	let classRanks = $state(new Map());

	async function loadClassmates(classKey) {
		classmatesLoading = true;
		classmatesError = '';
		try {
			const [list, results] = await Promise.all([
				getStudentsByClasses([classKey]),
				getResultsByClasses([classKey])
			]);
			const scoped = sortStudents(list.filter((s) => s.class === classKey));
			classmates = scoped;
			classRanks = computeClassRanks({
				students: scoped,
				cloudResults: results,
				loadLocalDraft: loadStoredDraft,
				config: getClassResultConfig(classKey)
			});
		} catch (err) {
			console.error(err);
			classmates = [];
			classRanks = new Map();
			classmatesError = formatResultError(err);
		} finally {
			classmatesLoading = false;
		}
	}

	let loadToken = 0;

	async function loadStudent(id, user) {
		const token = ++loadToken;
		loading = true;
		error = '';
		allowed = false;
		student = null;
		classmates = [];
		classmatesError = '';
		try {
			const [record, profile] = await Promise.all([
				getStudentById(id),
				user ? getCurrentUserProfile(user) : Promise.resolve(null)
			]);
			if (token !== loadToken) return;
			const classes = !user || isAdminRole(profile?.role) ? null : getAssignedClasses(profile);
			if (record && (classes === null || classes.includes(record.class))) {
				student = record;
				allowed = true;
				if (record.class) loadClassmates(record.class);
			}
		} catch (err) {
			console.error(err);
			if (token !== loadToken) return;
			error = err?.message || 'Failed to load student. Please try again.';
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	$effect(() => {
		if ($authLoading) return;
		const id = page.params.id;
		const user = $currentUser;
		loadStudent(id, user);
	});

	let classmateIndex = $derived(classmates.findIndex((s) => s.id === student?.id));
	let previousClassmate = $derived(classmateIndex > 0 ? classmates[classmateIndex - 1] : null);
	let nextClassmate = $derived(
		classmateIndex !== -1 && classmateIndex < classmates.length - 1
			? classmates[classmateIndex + 1]
			: null
	);

	function openStudent(id) {
		if (!id || id === student?.id) return;
		goto(resolve(`/students/${id}`));
	}

	function handleClassmateChange(event) {
		openStudent(event.currentTarget.value);
	}

	const switchButton =
		'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40';
</script>

<svelte:head>
	<title>{student?.name ? `${student.name} · Result Entry` : 'Result Entry'} · Result Manager</title
	>
</svelte:head>

<div class="relative min-h-dvh overflow-hidden px-4 py-8 sm:px-6 lg:py-10">
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-fuchsia-500/15 blur-3xl"
	></div>

	<div class="relative mx-auto max-w-7xl">
		<a
			href={resolve('/students')}
			class="inline-flex items-center gap-2 text-xs font-medium text-slate-400 transition hover:text-fuchsia-200"
		>
			<svg
				class="h-4 w-4"
				viewBox="0 0 20 20"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<path d="M12 5 7 10l5 5" />
			</svg>
			Back to Students
		</a>

		{#if loading}
			<div
				role="status"
				aria-live="polite"
				class="mt-6 flex flex-col items-center justify-center gap-3 rounded-2xl border border-indigo-400/20 bg-slate-900/70 px-6 py-16 text-center"
			>
				<span
					class="size-7 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent"
					aria-hidden="true"
				></span>
				<p class="text-sm font-semibold text-slate-100">Loading student and saved marks…</p>
				<p class="text-xs text-slate-400">
					Fetching details from Firestore — this usually takes just a moment.
				</p>
			</div>
		{:else if error}
			<div
				role="alert"
				class="mt-6 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-6 text-sm text-rose-200"
			>
				<p class="font-semibold">Could not load student</p>
				<p class="mt-1 break-words text-rose-200/80">{error}</p>
			</div>
		{:else if !allowed || !student}
			<div
				role="status"
				class="mt-6 rounded-2xl border border-white/10 bg-slate-900/70 px-6 py-16 text-center backdrop-blur-xl"
			>
				<h1 class="text-lg font-semibold text-white">Student not found</h1>
				<p class="mt-1 text-sm text-slate-400">
					This student doesn't exist or isn't in your assigned classes.
				</p>
				<a
					href={resolve('/students')}
					class="mt-5 inline-flex items-center justify-center rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500"
				>
					Back to Students
				</a>
			</div>
		{:else}
			<header class="mt-6 mb-6 flex flex-wrap items-end justify-between gap-4">
				<div>
					<p class="mb-1.5 text-xs font-semibold tracking-[0.2em] text-fuchsia-400 uppercase">
						Result Entry
					</p>
					<h1
						class="bg-linear-to-r from-white via-indigo-100 to-fuchsia-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl"
					>
						{student.name || 'Student'}
					</h1>
				</div>
				<a
					href={resolve(`/students/${student.id}/result`)}
					class="inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500"
				>
					<svg
						class="h-4 w-4"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<rect x="4" y="3" width="16" height="18" rx="2" />
						<path d="M8 7h8M8 11h8M8 15h4" />
					</svg>
					View Result Card →
				</a>
			</header>

			<section
				class="rounded-2xl border border-white/10 bg-slate-900/70 p-6 shadow-xl shadow-black/20 backdrop-blur-xl"
			>
				<div class="flex flex-wrap items-center justify-between gap-4">
					<div class="flex flex-wrap items-center gap-2">
						<span
							class="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-200"
						>
							Class {student.class || '—'}
						</span>
						<span
							class="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-200"
						>
							Section {student.section || 'None'}
						</span>
						<span
							class="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-slate-300"
						>
							Admission No. {student.admissionNo ?? '—'}
						</span>
					</div>

					{#if classmateIndex !== -1 || classmatesLoading}
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onclick={() => previousClassmate && openStudent(previousClassmate.id)}
								disabled={!previousClassmate}
								class={switchButton}
								title={previousClassmate ? previousClassmate.name : 'No previous student'}
							>
								← Prev
							</button>
							<select
								aria-label="Switch to another student in class {student.class}"
								value={student.id}
								onchange={handleClassmateChange}
								class="max-w-[240px] appearance-none rounded-xl border border-slate-700/80 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-100 transition outline-none focus:border-fuchsia-400/70 focus:ring-2 focus:ring-fuchsia-500/25"
							>
								{#each classmates as mate (mate.id)}
									<option value={mate.id}>
										{mate.name}{mate.admissionNo ? ` · Adm ${mate.admissionNo}` : ''}
									</option>
								{/each}
							</select>
							<button
								type="button"
								onclick={() => nextClassmate && openStudent(nextClassmate.id)}
								disabled={!nextClassmate}
								class={switchButton}
								title={nextClassmate ? nextClassmate.name : 'No next student'}
							>
								Next →
							</button>
						</div>
					{/if}
				</div>

				{#if classmatesError}
					<p class="mt-2 text-xs text-amber-200/80">{classmatesError}</p>
				{/if}

				<dl class="mt-5 grid grid-cols-1 gap-3 border-t border-white/10 pt-5 sm:grid-cols-2">
					<div class="rounded-xl bg-slate-800/40 px-3.5 py-3">
						<dt class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
							Mother's Name
						</dt>
						<dd class="mt-1 text-sm font-medium text-slate-100">{student.motherName || '—'}</dd>
					</div>
					<div class="rounded-xl bg-slate-800/40 px-3.5 py-3">
						<dt class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
							Father's Name
						</dt>
						<dd class="mt-1 text-sm font-medium text-slate-100">{student.fatherName || '—'}</dd>
					</div>
				</dl>
			</section>

			<div class="mt-6">
				<ResultEntryForm {student} ranks={classRanks.get(String(student.id)) ?? null} />
			</div>
		{/if}
	</div>
</div>
