<script>
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { tick } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { getStudentsByClasses } from '#lib/firebase/students.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';
	import { getAssignedClasses, getCurrentUserProfile, isAdminRole } from '#lib/firebase/users.js';
	import { formatResultError } from '#lib/firebase/results.js';
	import { fetchClassResultsFromServer } from '#lib/utils/result_live.js';
	import {
		buildBulkDocumentTitle,
		buildBulkEntries,
		filterBulkEntries,
		formatBulkClassLabel,
		getAllowedBulkClasses,
		pickInitialBulkClass
	} from '#lib/utils/bulk_print.js';
	import { loadStoredDraft } from '#lib/utils/result_draft.js';
	import { getClassResultConfig } from '#lib/utils/result_config.js';
	import { computeClassRanks } from '#lib/utils/class_ranks.js';
	import StudentResultCard from '#lib/components/StudentResultCard.svelte';

	let profile = $state(null);
	let profileLoading = $state(true);
	let allowedClasses = $state([]);
	let selectedClass = $state('');

	let entries = $state([]);
	let classRanks = $state(new Map());
	let selectedIds = new SvelteSet();
	let searchQuery = $state('');

	let loading = $state(true);
	let error = $state('');
	let printing = $state(false);

	let bulkTheme = $state('paper');
	let bulkViewMode = $state('all');

	let accessToken = 0;
	let loadToken = 0;

	let isAdmin = $derived(isAdminRole(profile?.role));
	let filteredEntries = $derived(filterBulkEntries(entries, searchQuery));
	let selectedEntries = $derived(entries.filter((entry) => selectedIds.has(entry.student.id)));
	let selectedCount = $derived(selectedEntries.length);
	let totalCount = $derived(entries.length);

	let allFilteredSelected = $derived(
		filteredEntries.length > 0 && filteredEntries.every((e) => selectedIds.has(e.student.id))
	);
	let someFilteredSelected = $derived(
		filteredEntries.some((e) => selectedIds.has(e.student.id)) && !allFilteredSelected
	);

	let withMarksCount = $derived(entries.filter((e) => e.readiness !== 'empty').length);
	let emptySelectedCount = $derived(selectedEntries.filter((e) => e.readiness === 'empty').length);
	let searchActive = $derived(searchQuery.trim().length > 0);

	async function loadClass(cls, { preserveSelection = false } = {}) {
		const token = ++loadToken;
		const target = String(cls ?? '').trim();
		if (!target || !$currentUser) {
			entries = [];
			selectedIds.clear();
			loading = false;
			return;
		}

		loading = true;
		error = '';
		try {
			const [studentList, cloudResults] = await Promise.all([
				getStudentsByClasses([target]),
				fetchClassResultsFromServer(target)
			]);
			if (token !== loadToken) return;

			classRanks = computeClassRanks({
				students: studentList,
				cloudResults,
				loadLocalDraft: loadStoredDraft,
				config: getClassResultConfig(target)
			});
			const previousSelected = new SvelteSet(selectedIds);
			entries = buildBulkEntries({
				classKey: target,
				students: studentList,
				cloudResults,
				loadLocalDraft: loadStoredDraft
			});
			replaceSelection(
				preserveSelection && previousSelected.size > 0
					? entries.filter((e) => previousSelected.has(e.student.id)).map((e) => e.student.id)
					: entries.map((e) => e.student.id)
			);
		} catch (err) {
			if (token !== loadToken) return;
			console.error(err);
			error = formatResultError(err);
			entries = [];
			selectedIds.clear();
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	async function loadAccess(user) {
		const token = ++accessToken;
		profileLoading = true;
		loading = true;
		error = '';
		entries = [];
		selectedIds.clear();

		if (!user) {
			profile = null;
			allowedClasses = [];
			selectedClass = '';
			profileLoading = false;
			loading = false;
			return;
		}

		try {
			const userProfile = await getCurrentUserProfile(user);
			if (token !== accessToken) return;
			profile = userProfile;
			const classes = getAllowedBulkClasses({
				isAdmin: isAdminRole(userProfile?.role),
				assignedClasses: getAssignedClasses(userProfile) ?? []
			});
			allowedClasses = classes;
			const initialClass = pickInitialBulkClass(classes, page.url.searchParams.get('class') ?? '');
			selectedClass = initialClass;
			searchQuery = '';
			profileLoading = false;
			await loadClass(initialClass);
		} catch (err) {
			if (token !== accessToken) return;
			console.error(err);
			profile = null;
			allowedClasses = [];
			error = formatResultError(err);
			profileLoading = false;
			loading = false;
		}
	}

	$effect(() => {
		if ($authLoading) return;
		const user = $currentUser;
		void loadAccess(user);
	});

	function handleClassChange(event) {
		const next = event.currentTarget.value;
		if (!next || next === selectedClass) return;
		selectedClass = next;
		void loadClass(next);
	}

	function replaceSelection(ids) {
		selectedIds.clear();
		for (const id of ids) selectedIds.add(id);
	}

	function toggleStudent(studentId) {
		if (selectedIds.has(studentId)) selectedIds.delete(studentId);
		else selectedIds.add(studentId);
	}

	function toggleAllFiltered() {
		if (allFilteredSelected) {
			for (const entry of filteredEntries) selectedIds.delete(entry.student.id);
		} else {
			for (const entry of filteredEntries) selectedIds.add(entry.student.id);
		}
	}

	function selectAll() {
		replaceSelection(entries.map((e) => e.student.id));
	}

	function clearSelection() {
		selectedIds.clear();
	}

	function selectOnlyWithMarks() {
		replaceSelection(entries.filter((e) => e.readiness !== 'empty').map((e) => e.student.id));
	}

	function removeEmptyFromSelection() {
		for (const entry of entries) {
			if (entry.readiness === 'empty') selectedIds.delete(entry.student.id);
		}
	}

	let printBackup = null;

	function beginPrintLayout() {
		if (!printBackup) {
			printBackup = { theme: bulkTheme, viewMode: bulkViewMode, title: document.title };
		}
		bulkTheme = 'paper';
		bulkViewMode = 'all';
		// Clean title so PDF filename / headers never include the site name.
		document.title = buildBulkDocumentTitle(selectedClass, selectedCount, totalCount);
	}

	function endPrintLayout() {
		if (!printBackup) return;
		const prev = printBackup;
		printBackup = null;
		bulkTheme = prev.theme;
		bulkViewMode = prev.viewMode;
		document.title = prev.title;
	}

	async function printBulk() {
		if (printing || selectedCount === 0) return;
		printing = true;
		beginPrintLayout();
		// Flush Svelte updates before the browser captures print layout.
		await tick();
		try {
			window.print();
		} finally {
			printing = false;
			endPrintLayout();
		}
	}

	// Ctrl+P / menu print also prints exactly the currently selected students.
	$effect(() => {
		window.addEventListener('beforeprint', beginPrintLayout);
		window.addEventListener('afterprint', endPrintLayout);
		return () => {
			window.removeEventListener('beforeprint', beginPrintLayout);
			window.removeEventListener('afterprint', endPrintLayout);
			endPrintLayout();
		};
	});

	const primaryButton =
		'inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500 focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:from-indigo-600 disabled:hover:to-fuchsia-600';
	const secondaryButton =
		'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-40';
</script>

<svelte:head>
	<title>Class Bulk Printing</title>
</svelte:head>

<div class="result-print-page relative min-h-dvh px-4 py-6 sm:px-6 lg:py-8">
	<div class="relative mx-auto max-w-6xl">
		<div class="no-print">
			<a
				href={resolve('/students')}
				class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-cyan-200"
			>
				&larr; Back to Students
			</a>

			<header class="mt-4 mb-6">
				<p class="mb-1 text-xs font-semibold tracking-[0.2em] text-cyan-400 uppercase">
					Class Result Printing
				</p>
				<div class="flex flex-wrap items-end justify-between gap-4">
					<div>
						<h1
							class="bg-linear-to-r from-white via-cyan-100 to-fuchsia-200 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-4xl"
						>
							Print a Class in One PDF
						</h1>
						<p class="mt-2 max-w-3xl text-xs leading-relaxed text-slate-400 sm:text-sm">
							Print every student in a class — or only the students you tick — together in
							<strong class="font-semibold text-slate-200">one single PDF</strong>. Each student
							gets exactly 2 A4 pages (front &amp; back) in class order, ready for duplex printing.
						</p>
					</div>
				</div>
			</header>

			{#if error}
				<div
					role="alert"
					class="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-100"
				>
					<span class="break-words">{error}</span>
					<button
						type="button"
						onclick={() => ($currentUser ? loadAccess($currentUser) : null)}
						class={secondaryButton}
					>
						Retry
					</button>
				</div>
			{/if}

			{#if $authLoading || profileLoading}
				<section
					role="status"
					class="rounded-2xl border border-white/10 bg-slate-900/70 px-6 py-12 text-center text-sm text-slate-300"
				>
					Loading your classes…
				</section>
			{:else if !$currentUser}
				<section
					class="rounded-2xl border border-indigo-400/25 bg-indigo-500/10 px-6 py-12 text-center"
				>
					<h2 class="text-lg font-semibold text-white">Sign in to print class results</h2>
					<p class="mt-2 text-sm text-slate-300">
						Use your school account to load students and results for your classes.
					</p>
					<a href={resolve('/login')} class="{primaryButton} mt-5">Sign in</a>
				</section>
			{:else if allowedClasses.length === 0}
				<section
					class="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-6 py-12 text-center"
				>
					<h2 class="text-lg font-semibold text-amber-100">No printable classes assigned</h2>
					<p class="mt-2 text-sm text-amber-100/80">
						Your account has no assigned classes with report card configuration. Ask an
						administrator to assign classes to your profile.
					</p>
				</section>
			{:else}
				<section
					class="rounded-2xl border border-white/10 bg-slate-900/80 p-4 shadow-xl backdrop-blur-xl sm:p-5"
				>
					<div class="flex flex-wrap items-end justify-between gap-4">
						<div class="w-full sm:w-auto sm:min-w-56">
							<label
								for="bulk-class-select"
								class="mb-1.5 block text-xs font-semibold tracking-wider text-slate-400 uppercase"
							>
								Class to print
							</label>
							<select
								id="bulk-class-select"
								data-testid="bulk-class-select"
								value={selectedClass}
								onchange={handleClassChange}
								class="w-full rounded-xl border border-slate-700 bg-slate-800/90 px-3.5 py-2.5 text-sm font-semibold text-white transition outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/30"
							>
								{#each allowedClasses as cls (cls)}
									<option value={cls}>{formatBulkClassLabel(cls)} ({cls})</option>
								{/each}
							</select>
							<p class="mt-1.5 text-[11px] text-slate-400">
								{isAdmin
									? 'Administrator: all classes available.'
									: 'Showing only your assigned classes.'}
							</p>
						</div>

						<div class="flex flex-wrap items-center gap-2">
							<button
								type="button"
								onclick={() => loadClass(selectedClass, { preserveSelection: true })}
								disabled={loading}
								class={secondaryButton}
							>
								{loading ? 'Loading…' : 'Refresh data'}
							</button>
							<button
								type="button"
								data-testid="bulk-print-button"
								onclick={printBulk}
								disabled={loading || selectedCount === 0 || printing}
								class={primaryButton}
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
									<path d="M6 9V2h12v7" />
									<path
										d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"
									/>
									<rect x="6" y="14" width="12" height="8" />
								</svg>
								{#if printing}
									Preparing print…
								{:else if selectedCount === 0}
									Select students to print
								{:else}
									Print {selectedCount}
									{selectedCount === 1 ? 'student' : 'students'} ({selectedCount * 2} pages)
								{/if}
							</button>
						</div>
					</div>

					<div
						class="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4 text-xs"
						data-testid="bulk-summary"
					>
						<span class="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-slate-300">
							In class: <strong class="text-white">{totalCount}</strong>
						</span>
						<span
							class="rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-2.5 py-1 text-cyan-100"
						>
							Selected: <strong data-testid="bulk-selected-count">{selectedCount}</strong>
						</span>
						<span
							class="rounded-lg border border-fuchsia-400/25 bg-fuchsia-500/10 px-2.5 py-1 text-fuchsia-100"
						>
							Output: <strong>{selectedCount * 2}</strong> PDF pages ·
							<strong>{selectedCount}</strong> duplex {selectedCount === 1 ? 'sheet' : 'sheets'}
						</span>
					</div>
				</section>

				{#if !loading && !error}
					<section
						class="mt-5 rounded-2xl border border-white/10 bg-slate-900/75 p-4 shadow-xl backdrop-blur-xl sm:p-5"
					>
						<div class="flex flex-wrap items-center justify-between gap-3">
							<div class="min-w-0 flex-1 sm:max-w-xs">
								<label for="bulk-search" class="sr-only">Filter students</label>
								<input
									id="bulk-search"
									type="search"
									placeholder="Filter by name, adm. no. or section…"
									bind:value={searchQuery}
									class="w-full rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs text-slate-100 outline-none placeholder:text-slate-500 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20"
								/>
							</div>

							<div class="flex flex-wrap items-center gap-2">
								<button
									type="button"
									data-testid="bulk-select-all"
									onclick={selectAll}
									disabled={selectedCount === totalCount && totalCount > 0}
									class={secondaryButton}
								>
									Select all ({totalCount})
								</button>
								<button
									type="button"
									data-testid="bulk-clear-selection"
									onclick={clearSelection}
									disabled={selectedCount === 0}
									class={secondaryButton}
								>
									Clear
								</button>
								{#if withMarksCount < totalCount}
									<button type="button" onclick={selectOnlyWithMarks} class={secondaryButton}>
										Only with marks ({withMarksCount})
									</button>
								{/if}
							</div>
						</div>

						<div class="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
							<label class="inline-flex cursor-pointer items-center gap-2 text-slate-300">
								<input
									type="checkbox"
									data-testid="bulk-select-filtered"
									checked={allFilteredSelected}
									indeterminate={someFilteredSelected}
									onchange={toggleAllFiltered}
									class="size-4 rounded border-slate-600 bg-slate-800 text-indigo-500 focus:ring-indigo-400"
								/>
								<span>
									{searchActive
										? `Select matching (${filteredEntries.length})`
										: `Select visible (${filteredEntries.length})`}
								</span>
							</label>
							<p class="text-slate-500">
								Sheets print in alphabetical order, regardless of tick order.
							</p>
						</div>

						{#if entries.length === 0}
							<p
								class="mt-5 rounded-xl border border-dashed border-white/15 bg-white/5 px-4 py-8 text-center text-xs text-slate-400"
							>
								No students found in {formatBulkClassLabel(selectedClass)}.
							</p>
						{:else if filteredEntries.length === 0}
							<p
								class="mt-5 rounded-xl border border-dashed border-white/15 bg-white/5 px-4 py-8 text-center text-xs text-slate-400"
							>
								No students match “{searchQuery}”.
								<button
									type="button"
									onclick={() => (searchQuery = '')}
									class="font-semibold text-cyan-300 underline"
								>
									Clear filter
								</button>
							</p>
						{:else}
							<ul
								class="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3"
								data-testid="bulk-student-list"
							>
								{#each filteredEntries as entry (entry.student.id)}
									<li>
										<label
											class="flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition {selectedIds.has(
												entry.student.id
											)
												? 'border-indigo-400/40 bg-indigo-500/10'
												: 'border-white/10 bg-slate-800/40 hover:border-white/25'}"
										>
											<input
												type="checkbox"
												data-testid="bulk-student-checkbox"
												data-student-id={entry.student.id}
												checked={selectedIds.has(entry.student.id)}
												onchange={() => toggleStudent(entry.student.id)}
												class="mt-0.5 size-4 shrink-0 rounded border-slate-600 bg-slate-800 text-indigo-500 focus:ring-indigo-400"
											/>
											<span class="min-w-0 flex-1">
												<span class="flex items-start justify-between gap-2">
													<span class="truncate text-xs font-semibold text-white">
														{entry.student.name || 'Student'}
													</span>
													<span
														title={entry.badgeDetail}
														class="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold {entry.readiness ===
														'ready'
															? 'bg-emerald-500/15 text-emerald-300'
															: entry.readiness === 'partial'
																? 'bg-amber-500/15 text-amber-300'
																: 'bg-rose-500/15 text-rose-300'}"
													>
														{entry.badgeLabel}
													</span>
												</span>
												<span
													class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400"
												>
													<span>Adm {entry.student.admissionNo ?? '—'}</span>
													<span>·</span>
													<span>Sec {entry.student.section || 'None'}</span>
													{#if entry.hasLocalDraft}
														<span
															title="A browser draft saved on this device exists and is merged with Firestore marks (newer version wins)."
															class="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-medium text-fuchsia-200"
														>
															Local draft
														</span>
													{/if}
												</span>
											</span>
										</label>
									</li>
								{/each}
							</ul>
						{/if}

						{#if emptySelectedCount > 0 && selectedCount > 0}
							<div
								class="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100"
							>
								<span>
									<strong>{emptySelectedCount}</strong> selected
									{emptySelectedCount === 1 ? 'student has' : 'students have'} no marks entered yet —
									their cards will print empty rows.
								</span>
								<button
									type="button"
									onclick={removeEmptyFromSelection}
									class="rounded-lg border border-amber-300/30 bg-amber-400/10 px-2.5 py-1 font-semibold text-amber-100 transition hover:bg-amber-400/20"
								>
									Remove without marks
								</button>
							</div>
						{/if}
					</section>

					<section
						class="mt-4 rounded-2xl border border-cyan-400/15 bg-cyan-500/5 px-4 py-3 text-[11px] leading-relaxed text-slate-300"
					>
						<p class="font-semibold text-cyan-200">For one clean PDF (or duplex printing):</p>
						<ul class="mt-1 list-inside list-disc space-y-0.5 text-slate-400">
							<li>
								Click the print button above (or press <kbd
									class="rounded bg-slate-800 px-1 text-slate-200"
								>
									Ctrl+P
								</kbd>
								— Ctrl+P prints the selected students too). Choose
								<strong class="text-slate-200">Save as PDF</strong>
								to get a single file for everyone selected.
							</li>
							<li>
								Use <strong class="text-slate-200">Portrait</strong>,
								<strong class="text-slate-200">Scale: Default (100%)</strong>,
								<strong class="text-slate-200">Margins: None</strong>, and turn off
								<strong class="text-slate-200">Headers and footers</strong>.
							</li>
							<li>
								For paper printing, enable <strong class="text-slate-200">
									Two-sided / Flip on long edge
								</strong>: every student is exactly one front + one back sheet, and Page 2 never
								shows the student's name.
							</li>
						</ul>
					</section>

					<div class="mt-8 mb-4 flex flex-wrap items-center justify-between gap-2">
						<h2 class="text-sm font-semibold text-slate-200">
							Print preview ({selectedCount}
							{selectedCount === 1 ? 'student' : 'students'})
						</h2>
						<p class="text-[11px] text-slate-400">
							{selectedCount === 0
								? 'Tick students above to preview and print their cards.'
								: 'Each student = Page 1 front + Page 2 back.'}
						</p>
					</div>
				{/if}

				{#if loading}
					<div role="status" class="space-y-3">
						<div
							class="h-40 animate-pulse rounded-2xl border border-white/10 bg-slate-900/70"
						></div>
						<div
							class="h-40 animate-pulse rounded-2xl border border-white/10 bg-slate-900/70"
						></div>
						<p class="text-center text-xs text-slate-400">
							Loading students and Firestore results for {formatBulkClassLabel(selectedClass)}…
						</p>
					</div>
				{/if}
			{/if}
		</div>

		<!-- Combined preview + single print job: ONLY selected students, front + back each -->
		<div class="bulk-print-stack" data-testid="bulk-print-stack">
			{#each selectedEntries as entry, index (entry.student.id)}
				<div class="bulk-student-block" data-student-sheet={entry.student.id}>
					<div
						class="no-print flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2 text-xs text-slate-300"
					>
						<span>
							<span class="font-semibold text-cyan-300">Sheet {index + 1} of {selectedCount}</span>
							· <strong class="text-white">{entry.student.name || 'Student'}</strong>
							· {formatBulkClassLabel(entry.student.class)}{entry.student.section &&
							entry.student.section !== 'None'
								? ` · Section ${entry.student.section}`
								: ''}
							· Adm {entry.student.admissionNo ?? '—'}
						</span>
						<a
							href={resolve(`/students/${entry.student.id}/result`)}
							class="text-xs font-medium text-indigo-300 transition hover:text-fuchsia-200"
						>
							Open individual card &rarr;
						</a>
					</div>

					<StudentResultCard
						student={entry.student}
						result={entry.draft}
						ranks={classRanks.get(String(entry.student.id)) ?? null}
						mode="full"
						theme={bulkTheme}
						viewMode={bulkViewMode}
						showControls={false}
					/>
				</div>
			{/each}
		</div>
	</div>
</div>
