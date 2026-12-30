<script>
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { tick } from 'svelte';
	import { getStudentById, getStudentsByClasses } from '#lib/firebase/students.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';
	import { getAssignedClasses, getCurrentUserProfile, isAdminRole } from '#lib/firebase/users.js';
	import { formatResultError } from '#lib/firebase/results.js';
	import { sortStudents } from '#lib/utils/grade.js';
	import { computeClassRanks } from '#lib/utils/class_ranks.js';
	import {
		fetchStudentResultFromServer,
		subscribeToClassResults,
		subscribeToStudentResult
	} from '#lib/utils/result_live.js';
	import {
		buildCoScholasticPayload,
		buildTermPayload,
		createStudentDraft,
		getClassResultConfig,
		getTermsForClass,
		mergeResultDraftSources
	} from '#lib/utils/result_config.js';
	import { loadStoredDraft } from '#lib/utils/result_draft.js';
	import StudentResultCard from '#lib/components/StudentResultCard.svelte';

	let student = $state(null);
	let loading = $state(true);
	let error = $state('');
	let allowed = $state(false);

	let classmates = $state([]);
	let classmatesLoading = $state(false);
	let classmatesError = $state('');
	let classRanks = $state(new Map());

	let resultLoading = $state(false);
	let cloudDoc = $state(null);
	let cloudError = $state('');
	let userClasses = $state('');
	let cachedResult = $state(false);
	let mergedDraft = $state(null);
	let cloudDraft = $state(null);
	let includeLocalDraft = $state(true);
	let loadToken = 0;
	let resultLoadToken = 0;
	let classmateLoadToken = 0;
	let unsubscribeResult = null;
	let unsubscribeClassResults = null;
	let cachedNoticeTimer = null;

	let theme = $state('paper');
	let viewMode = $state('all');
	let selectedTerm = $state('');

	let config = $derived(student ? getClassResultConfig(student.class) : null);

	function canonicalMatches(configRef, a, b) {
		if (!configRef || !a || !b) return false;
		for (const t of getTermsForClass(configRef)) {
			const pa = JSON.stringify(buildTermPayload(configRef, t.id, a.terms?.[t.id]));
			const pb = JSON.stringify(buildTermPayload(configRef, t.id, b.terms?.[t.id]));
			if (pa !== pb) return false;
		}
		const ca = JSON.stringify(buildCoScholasticPayload(a, configRef));
		const cb = JSON.stringify(buildCoScholasticPayload(b, configRef));
		return ca === cb;
	}

	let hasUnsyncedLocal = $derived(
		config && mergedDraft && cloudDraft ? !canonicalMatches(config, mergedDraft, cloudDraft) : false
	);
	let displayResult = $derived(
		includeLocalDraft && mergedDraft
			? mergedDraft
			: (cloudDraft ?? createStudentDraft(student, config, null))
	);

	function applyClassResults(list, results, classKey) {
		const scoped = sortStudents(list.filter((s) => s.class === classKey));
		classmates = scoped;
		classRanks = computeClassRanks({
			students: scoped,
			cloudResults: results,
			loadLocalDraft: loadStoredDraft,
			config: getClassResultConfig(classKey)
		});
	}

	async function loadClassmates(classKey) {
		const token = ++classmateLoadToken;
		unsubscribeClassResults?.();
		unsubscribeClassResults = null;
		classmatesLoading = true;
		classmatesError = '';
		try {
			const list = await getStudentsByClasses([classKey]);
			if (token !== classmateLoadToken) return;
			applyClassResults(list, [], classKey);
			unsubscribeClassResults = subscribeToClassResults(
				classKey,
				(results) => {
					if (token !== classmateLoadToken) return;
					applyClassResults(list, results, classKey);
					classmatesLoading = false;
				},
				(err) => {
					if (token !== classmateLoadToken) return;
					console.error(err);
					classmatesError = formatResultError(err);
					classmatesLoading = false;
				}
			);
		} catch (err) {
			if (token !== classmateLoadToken) return;
			console.error(err);
			classmates = [];
			classRanks = new Map();
			classmatesError = formatResultError(err);
		} finally {
			if (token === classmateLoadToken) classmatesLoading = false;
		}
	}

	function applyCloudResult(stu, cfg, cloud, fromCache = false, error = '') {
		const mergedPair = mergeResultDraftSources(stu, cfg, loadStoredDraft(stu.id), cloud);
		cloudDoc = cloud;
		cloudDraft = mergedPair.cloudDraft;
		mergedDraft = mergedPair.draft;
		cloudError = error;
		resultLoading = false;
		clearTimeout(cachedNoticeTimer);
		if (fromCache && !error) {
			// Firestore emits a cached snapshot before the server response even when online;
			// only flag stale cached results if no fresh snapshot arrives shortly.
			cachedNoticeTimer = setTimeout(() => {
				cachedResult = true;
			}, 1500);
		} else {
			cachedResult = false;
		}
	}

	function listenToResult(stu, cfg, token, onFirstEvent = null) {
		unsubscribeResult?.();
		unsubscribeResult = null;
		if (token !== resultLoadToken || !$currentUser) {
			onFirstEvent?.();
			return;
		}
		unsubscribeResult = subscribeToStudentResult(
			stu.id,
			(cloud, fromCache) => {
				if (token === resultLoadToken) applyCloudResult(stu, cfg, cloud, fromCache);
				onFirstEvent?.();
			},
			(err) => {
				console.error(err);
				if (token === resultLoadToken)
					applyCloudResult(stu, cfg, null, false, formatResultError(err));
				onFirstEvent?.();
			}
		);
	}

	// Live Firestore listener: marks saved on another device appear in the result sheet
	// without a manual reload, while unsaved local drafts stay merged term-by-term.
	async function loadResultData(stu, cfg, uid, token) {
		resultLoading = true;
		cloudError = '';
		cachedResult = false;
		clearTimeout(cachedNoticeTimer);
		unsubscribeResult?.();
		unsubscribeResult = null;
		if (token !== resultLoadToken) return;
		if (!uid) {
			applyCloudResult(stu, cfg, null);
			return;
		}
		await new Promise((done) => listenToResult(stu, cfg, token, done));
	}

	async function loadStudent(id, user) {
		const token = ++loadToken;
		const rToken = ++resultLoadToken;
		loading = true;
		error = '';
		allowed = false;
		student = null;
		classmates = [];
		classRanks = new Map();
		classmatesError = '';
		cloudDoc = null;
		cloudDraft = null;
		mergedDraft = null;
		cloudError = '';
		includeLocalDraft = true;
		try {
			const [record, profile] = await Promise.all([
				getStudentById(id),
				user ? getCurrentUserProfile(user) : Promise.resolve(null)
			]);
			if (token !== loadToken) return;
			const classes = !user || isAdminRole(profile?.role) ? null : getAssignedClasses(profile);
			userClasses = !user
				? 'signed out'
				: classes === null
					? 'all classes (admin)'
					: classes.join(', ') || 'no assigned classes';
			if (record && (classes === null || classes.includes(record.class))) {
				student = record;
				allowed = true;
				const cfg = getClassResultConfig(record.class);
				if (record.class) loadClassmates(record.class);
				if (cfg) {
					await loadResultData(record, cfg, user?.uid ?? null, rToken);
				}
			}
		} catch (err) {
			console.error(err);
			if (token !== loadToken) return;
			error = formatResultError(err);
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

	$effect(() => () => {
		clearTimeout(cachedNoticeTimer);
		unsubscribeResult?.();
		unsubscribeClassResults?.();
	});

	async function retryResultLoad() {
		if (!student || !config) return;
		const token = ++resultLoadToken;
		await loadResultData(student, config, $currentUser?.uid ?? null, token);
	}

	// Bypass the local cache and force a real Firestore server read. This fetches the
	// saved document immediately and surfaces exact Firestore errors when offline/denied.
	async function refreshFromFirestore() {
		if (!student || !config || resultLoading) return;
		const token = resultLoadToken;
		const stu = student;
		const cfg = config;
		resultLoading = true;
		cloudError = '';
		cachedResult = false;
		clearTimeout(cachedNoticeTimer);
		unsubscribeResult?.();
		unsubscribeResult = null;
		try {
			const cloud = await fetchStudentResultFromServer(stu.id);
			if (token === resultLoadToken) applyCloudResult(stu, cfg, cloud, false);
		} catch (err) {
			console.error(err);
			if (token === resultLoadToken)
				applyCloudResult(stu, cfg, null, false, formatResultError(err));
		} finally {
			resultLoading = false;
		}
		if (token === resultLoadToken) listenToResult(stu, cfg, token);
		if (stu.class) await loadClassmates(stu.class);
	}

	let classmateIndex = $derived(classmates.findIndex((s) => s.id === student?.id));
	let previousClassmate = $derived(classmateIndex > 0 ? classmates[classmateIndex - 1] : null);
	let nextClassmate = $derived(
		classmateIndex !== -1 && classmateIndex < classmates.length - 1
			? classmates[classmateIndex + 1]
			: null
	);

	function openStudentResult(id) {
		if (!id || id === student?.id) return;
		goto(resolve(`/students/${id}/result`));
	}

	function handleClassmateChange(event) {
		openStudentResult(event.currentTarget.value);
	}

	let printing = $state(false);
	let enteringMarks = $state(false);
	let printBackup = null;

	function beginPrintLayout() {
		if (!printBackup) {
			printBackup = { theme, viewMode, title: document.title };
		}
		theme = 'paper';
		viewMode = 'all';
		// Clean title so browser headers never show the site name ("Result Manager").
		document.title = student?.name || 'Report Card';
	}

	function endPrintLayout() {
		if (!printBackup) return;
		const prev = printBackup;
		printBackup = null;
		theme = prev.theme;
		viewMode = prev.viewMode;
		document.title = prev.title;
	}

	async function printReport() {
		if (printing) return;
		printing = true;
		beginPrintLayout();
		// Flush Svelte state changes to the DOM before the browser captures print layout.
		await tick();
		try {
			window.print();
		} finally {
			printing = false;
			endPrintLayout();
		}
	}

	// Ctrl+P / menu print also uses clean paper, all-terms layout, and a clean title (restored after).
	$effect(() => {
		window.addEventListener('beforeprint', beginPrintLayout);
		window.addEventListener('afterprint', endPrintLayout);
		return () => {
			window.removeEventListener('beforeprint', beginPrintLayout);
			window.removeEventListener('afterprint', endPrintLayout);
			endPrintLayout();
		};
	});

	const switchButton =
		'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40';
</script>

<svelte:head>
	<title>{student?.name ? `${student.name} - Report Card` : 'Report Card'}</title>
</svelte:head>

<div class="result-print-page relative min-h-dvh overflow-hidden px-4 py-8 sm:px-6 lg:py-10">
	<div
		aria-hidden="true"
		class="print-hidden-bg pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="print-hidden-bg pointer-events-none absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-fuchsia-500/15 blur-3xl"
	></div>

	<div class="relative mx-auto max-w-6xl">
		<div class="no-print flex flex-wrap items-center justify-between gap-3">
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

			{#if student && allowed}
				<div class="flex flex-wrap items-center gap-2">
					{#if enteringMarks}
						<span
							role="status"
							class="inline-flex items-center gap-2 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-4 py-2 text-xs font-semibold text-indigo-200"
						>
							<span
								class="size-3 animate-spin rounded-full border-2 border-indigo-300 border-t-transparent"
								aria-hidden="true"
							></span>
							Opening marks editor…
						</span>
					{/if}
					<a
						href={resolve(`/students/${student.id}`)}
						onclick={() => (enteringMarks = true)}
						class="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white"
					>
						<svg
							class="h-3.5 w-3.5"
							viewBox="0 0 20 20"
							fill="none"
							stroke="currentColor"
							stroke-width="1.7"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M13.5 3.5 16.5 6.5 7 16H4v-3l9.5-9.5Z" />
						</svg>
						Enter / Edit Marks
					</a>
					<button
						type="button"
						onclick={printReport}
						class="inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500"
					>
						<svg
							class="h-3.5 w-3.5"
							viewBox="0 0 20 20"
							fill="none"
							stroke="currentColor"
							stroke-width="1.7"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path
								d="M6 9V3h8v6M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"
							/>
							<path d="M6 14h8v4H6z" />
						</svg>
						Print / Save PDF
					</button>
				</div>
			{/if}
		</div>

		{#if loading}
			<div role="status" class="mt-6 animate-pulse space-y-4">
				<div class="h-28 rounded-2xl border border-white/10 bg-slate-900/70"></div>
				<div class="h-[36rem] rounded-3xl border border-white/10 bg-slate-900/70"></div>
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
			<header class="no-print mt-6 mb-5">
				<p class="mb-1 text-xs font-semibold tracking-[0.2em] text-cyan-400 uppercase">
					Result Card
				</p>
				<div class="flex flex-wrap items-end justify-between gap-3">
					<div>
						<h1
							class="bg-linear-to-r from-white via-cyan-100 to-fuchsia-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl"
						>
							{student.name || 'Student'}
						</h1>
						<p class="mt-1.5 text-xs text-slate-400">
							Class <span class="font-medium text-slate-200">{student.class || '—'}</span>
							· Section <span class="font-medium text-slate-200">{student.section || 'None'}</span>
							· Adm No. <span class="font-medium text-slate-200">{student.admissionNo ?? '—'}</span>
						</p>
						<p class="mt-1 text-[11px] text-slate-500">
							{#if $currentUser?.email}
								Signed in as <span class="text-slate-300">{$currentUser.email}</span>
								· access: <span class="text-slate-300">{userClasses}</span>
								{#if cloudDoc?.updatedByEmail && cloudDoc.updatedByEmail !== $currentUser.email}
									· <span class="text-amber-300">
										last saved by {cloudDoc.updatedByEmail}
									</span>
								{/if}
							{:else}
								Signed out — Firestore results cannot be loaded
							{/if}
						</p>
					</div>

					<div class="flex flex-wrap items-center gap-2 text-xs">
						<button
							type="button"
							onclick={refreshFromFirestore}
							disabled={resultLoading}
							class="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 font-semibold text-cyan-100 transition hover:bg-cyan-500/20 disabled:opacity-50"
						>
							↻ Reload from Firestore
						</button>
						{#if resultLoading}
							<span
								class="inline-flex items-center gap-2 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3 py-1.5 font-medium text-indigo-200"
							>
								<span class="size-2 animate-pulse rounded-full bg-indigo-400"></span>
								Loading Firestore results…
							</span>
						{:else if cloudDoc && !hasUnsyncedLocal}
							<span
								class="inline-flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 font-medium text-emerald-200"
							>
								<span class="size-2 rounded-full bg-emerald-400"></span>
								Saved in Firestore
							</span>
						{:else if hasUnsyncedLocal}
							<span
								class="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 font-medium text-amber-200"
							>
								<span class="size-2 rounded-full bg-amber-400"></span>
								Includes unsaved local changes
							</span>
						{:else}
							<span
								class="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 font-medium text-slate-300"
							>
								Not saved in Firestore yet
							</span>
						{/if}
					</div>
				</div>

				<!-- Classmate switcher -->
				<div
					class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/70 px-4 py-3 backdrop-blur-xl"
				>
					<span class="text-xs font-medium text-slate-400">
						{#if classmateIndex !== -1}
							Student <span class="font-semibold text-slate-200">{classmateIndex + 1}</span> of
							<span class="font-semibold text-slate-200">{classmates.length}</span> in class {student.class}
						{:else if classmatesLoading}
							Loading classmates…
						{:else}
							Class {student.class} results
						{/if}
					</span>

					{#if classmateIndex !== -1 || classmatesLoading}
						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onclick={() => previousClassmate && openStudentResult(previousClassmate.id)}
								disabled={!previousClassmate}
								class={switchButton}
								title={previousClassmate ? previousClassmate.name : 'No previous student'}
							>
								← Prev
							</button>
							<select
								aria-label="Switch to another student's result in class {student.class}"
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
								onclick={() => nextClassmate && openStudentResult(nextClassmate.id)}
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

				<!-- Data source notices -->
				<div class="mt-4 space-y-2.5">
					{#if cloudError}
						<div
							role="alert"
							class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-100"
						>
							<div>
								<p class="font-semibold">
									Could not load Firestore results — showing local draft instead
								</p>
								<p class="mt-0.5 break-words text-rose-200/90">{cloudError}</p>
								{#if cloudError.includes('permission-denied')}
									<p class="mt-1 text-rose-200/80">
										Check that this device is signed in with the teacher/admin Google account that
										has a <code>users/&lt;uid&gt;</code> document with this class assigned, and that
										<code>firestore.rules</code> is published.
									</p>
								{:else if cloudError.includes('unavailable')}
									<p class="mt-1 text-rose-200/80">
										Firestore server could not be reached. Check your internet connection and that <code>
											firestore.googleapis.com
										</code> is not blocked on this network.
									</p>
								{/if}
							</div>
							<button
								type="button"
								onclick={retryResultLoad}
								disabled={resultLoading}
								class="rounded-lg border border-rose-300/30 bg-rose-500/15 px-3 py-1.5 font-semibold text-rose-100 transition hover:bg-rose-500/25 disabled:opacity-50"
							>
								Retry
							</button>
						</div>
					{:else if !$currentUser}
						<p
							class="rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
						>
							You are signed out — only local drafts on this device are shown. Marks saved on your
							laptop in Firestore require signing in with the same school account here.
							<a href={resolve('/login')} class="ml-1 font-semibold underline underline-offset-2">
								Sign in
							</a>
						</p>
					{:else if cachedResult && cloudDoc}
						<p
							class="rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
						>
							Offline or reconnecting — showing the last result cached on this device. Click “Reload
							from Firestore” once connected to force a direct server read and show any exact
							Firestore error.
						</p>
					{:else if cachedResult && !cloudDoc}
						<div
							class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
						>
							<p>
								Firestore returned only cached/empty data — no live server response on this device.
								Click “Reload from Firestore” to force a direct server read; any exact Firestore
								error (permission-denied / unavailable) will appear here.
							</p>
							<button
								type="button"
								onclick={refreshFromFirestore}
								disabled={resultLoading}
								class="rounded-lg border border-amber-300/30 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-50"
							>
								Force server read
							</button>
						</div>
					{:else if !resultLoading && !cloudDoc}
						<div
							class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
						>
							<p>
								No saved result document found in Firestore for this student. Check that you are
								signed in with the same account used on your laptop and that the marks were saved to
								Firestore.
							</p>
							<button
								type="button"
								onclick={refreshFromFirestore}
								disabled={resultLoading}
								class="rounded-lg border border-amber-300/30 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-100 transition hover:bg-amber-500/25 disabled:opacity-50"
							>
								Retry
							</button>
						</div>
					{/if}

					{#if $currentUser?.email && cloudDoc?.updatedByEmail && cloudDoc.updatedByEmail !== $currentUser.email}
						<p
							class="rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
						>
							This result was last saved to Firestore by
							<span class="font-semibold">{cloudDoc.updatedByEmail}</span>, which is different from
							your current account. Sign in with an authorized teacher/admin account to read and
							update these marks.
						</p>
					{/if}

					{#if hasUnsyncedLocal}
						<div
							class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
						>
							<label class="flex cursor-pointer items-center gap-2 font-medium">
								<input
									type="checkbox"
									bind:checked={includeLocalDraft}
									class="size-3.5 rounded border-amber-300/50 bg-slate-900 text-amber-500 focus:ring-amber-400"
								/>
								Show unsaved changes saved on this device
							</label>
							<a
								href={resolve(`/students/${student.id}`)}
								class="font-semibold text-amber-200 underline underline-offset-2 hover:text-white"
							>
								Open Marks Entry to save to Firestore →
							</a>
						</div>
					{/if}
				</div>
			</header>

			{#if !config}
				<section
					role="status"
					class="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-6 py-12 text-center text-sm text-amber-100"
				>
					No result configuration was found for class <strong>{student.class || '—'}</strong>.
				</section>
			{:else if !resultLoading || mergedDraft}
				<StudentResultCard
					{student}
					result={displayResult}
					ranks={classRanks.get(String(student.id)) ?? null}
					bind:theme
					bind:viewMode
					bind:selectedTerm
				/>
			{/if}
		{/if}
	</div>
</div>
