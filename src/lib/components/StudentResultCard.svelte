<script>
	import schoolLogo from '#lib/assets/school-logo.png';
	import {
		getClassResultConfig,
		getHiddenCoScholasticNamesForTerm,
		getReportFamily,
		getTermsForClass,
		createStudentDraft
	} from '#lib/utils/result_config.js';
	import {
		averageGradeLabel,
		buildGrandTotals,
		buildKgCoScholasticMatrix,
		buildTermReportModel,
		buildYearlyCoScholasticGroups,
		formatReportClassLabel,
		getExamShortLabel,
		getGradeScaleDisplay,
		buildYearProgressReport,
		getResultOverview
	} from '#lib/utils/result_summary.js';

	/**
	 * Reusable student result view.
	 * - mode="full": two-part report card (Page 1: scholastic marks + per-term result/remark summary;
	 *   Page 2: co-scholastic grading + subject-wise progress graphs).
	 * - mode="card": compact summary card for grids of many students (like the student directory).
	 *
	 * `result` may be a raw Firestore `results/{studentId}` document OR a local canonical draft —
	 * both are normalized with createStudentDraft().
	 */
	let {
		student,
		result = null,
		mode = 'full',
		href = '',
		session = '2025 – 2026',
		theme = $bindable('paper'),
		viewMode = $bindable('all'),
		selectedTerm = $bindable(''),
		showControls = true
	} = $props();

	const gradeScale = getGradeScaleDisplay();

	let config = $derived(getClassResultConfig(student?.class));
	let terms = $derived(config ? getTermsForClass(config) : []);
	let family = $derived(config ? getReportFamily(config) : 'PRIMARY');
	let isKg = $derived(family === 'KG');
	let isDark = $derived(theme === 'dark');

	// Normalize any stored source (Firestore doc or draft) into canonical shape once.
	let draft = $derived(config && student ? createStudentDraft(student, config, result) : null);

	let activeTermId = $derived(
		terms.some((t) => t.id === selectedTerm) ? selectedTerm : (terms[0]?.id ?? '')
	);

	let termEntries = $derived(
		config
			? terms.map((t) => ({
					...t,
					model: buildTermReportModel(config, t.id, draft?.terms?.[t.id])
				}))
			: []
	);

	let activeTermEntry = $derived(
		termEntries.find((t) => t.id === activeTermId) ?? termEntries[0] ?? null
	);

	// Cross-term subject matrix for the all-terms table (avoids per-cell searches in markup).
	let scholasticMatrix = $derived.by(() => {
		if (!termEntries.length) return [];
		const firstRows = termEntries[0].model.rows;
		return firstRows.map((firstRow) => ({
			id: firstRow.id,
			displayName: firstRow.displayName,
			type: firstRow.type,
			terms: termEntries.map((entry) => {
				const row = entry.model.rows.find((r) => r.id === firstRow.id);
				return {
					termId: entry.id,
					cells: row?.cells ?? [],
					total: row?.total ?? { label: '', suffix: '', tone: 'na', max: null }
				};
			})
		}));
	});

	let grandTotals = $derived(buildGrandTotals(termEntries));
	let grandDenominator = $derived(
		grandTotals.activeMax > 0 ? grandTotals.activeMax : grandTotals.fullMax
	);
	let yearChartHeight = $derived(!isKg ? 476 : kgMatrix.length >= 11 ? 406 : 428);
	let yearProgress = $derived(buildYearProgressReport(config, termEntries, 700, yearChartHeight));
	let roomyMarksClass = $derived(
		scholasticMatrix.length === 3
			? 'roomy-marks roomy-3'
			: scholasticMatrix.length === 4
				? 'roomy-marks roomy-4'
				: scholasticMatrix.length > 0 && scholasticMatrix.length <= 9
					? 'mid-marks'
					: ''
	);

	let yearlyCoGroups = $derived(
		!isKg && draft ? buildYearlyCoScholasticGroups(draft.coScholastic) : []
	);
	let yearlyCoFilled = $derived(yearlyCoGroups.reduce((s, g) => s + g.filled, 0));
	let yearlyCoTotal = $derived(yearlyCoGroups.reduce((s, g) => s + g.total, 0));
	let kgMatrix = $derived(isKg && config ? buildKgCoScholasticMatrix(config, draft) : []);
	let kgOverallCoGrade = $derived(averageGradeLabel(kgMatrix.map((r) => r.grandGrade)));
	let hiddenKgCoNames = $derived(
		config && isKg && activeTermId ? getHiddenCoScholasticNamesForTerm(config, activeTermId) : []
	);

	let overview = $derived(
		config
			? getResultOverview(config, draft)
			: { terms: [], startedTerms: 0, totalTerms: 0, completedTerms: 0, yearlyCo: null }
	);

	// Card-mode selected term (defaults to first term that has data, else first term).
	let cardTermId = $state('');
	let effectiveCardTermId = $derived(
		overview.terms.some((t) => t.id === cardTermId)
			? cardTermId
			: (overview.terms.find((t) => t.hasAny)?.id ?? overview.terms[0]?.id ?? '')
	);
	let cardTermModel = $derived(
		config && effectiveCardTermId
			? buildTermReportModel(config, effectiveCardTermId, draft?.terms?.[effectiveCardTermId])
			: null
	);
	let cardTermPreviewRows = $derived(
		cardTermModel ? cardTermModel.rows.filter((r) => r.type === 'MARKS').slice(0, 4) : []
	);
	let cardMarksExtra = $derived(
		cardTermModel ? Math.max(0, cardTermModel.marksSubjectsTotal - cardTermPreviewRows.length) : 0
	);

	const TERM_ACCENTS = [
		{ paper: 'bg-indigo-100/80 text-indigo-950', dark: 'bg-indigo-500/20 text-indigo-100' },
		{ paper: 'bg-violet-100/80 text-violet-950', dark: 'bg-violet-500/20 text-violet-100' },
		{ paper: 'bg-cyan-100/80 text-cyan-950', dark: 'bg-cyan-500/20 text-cyan-100' },
		{ paper: 'bg-fuchsia-100/80 text-fuchsia-950', dark: 'bg-fuchsia-500/20 text-fuchsia-100' }
	];

	function termAccent(index, dark) {
		const item = TERM_ACCENTS[index % TERM_ACCENTS.length];
		return dark ? item.dark : item.paper;
	}

	function gradeBadgeClass(grade, dark) {
		const g = String(grade || '').toUpperCase();
		if (g.startsWith('A')) {
			return dark
				? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/30'
				: 'bg-emerald-100 text-emerald-800 ring-emerald-300/80';
		}
		if (g.startsWith('B')) {
			return dark
				? 'bg-cyan-500/20 text-cyan-200 ring-cyan-400/30'
				: 'bg-sky-100 text-sky-800 ring-sky-300/80';
		}
		if (g.startsWith('C')) {
			return dark
				? 'bg-amber-500/20 text-amber-200 ring-amber-400/30'
				: 'bg-amber-100 text-amber-800 ring-amber-300/80';
		}
		return dark
			? 'bg-rose-500/20 text-rose-200 ring-rose-400/30'
			: 'bg-rose-100 text-rose-800 ring-rose-300/80';
	}

	function activeTermLabel(termId) {
		return terms.find((t) => t.id === termId)?.name ?? termId;
	}

	function resultTextClass(text, dark) {
		const t = String(text || '').toUpperCase();
		if (t === 'PASS' || t === 'PROMOTED') {
			return dark ? 'text-emerald-300' : 'text-emerald-700';
		}
		if (t === 'FAIL') return dark ? 'text-rose-300' : 'text-rose-700';
		return dark ? 'text-slate-100' : 'text-slate-800';
	}

	function formatSavedDate(iso) {
		if (!iso) return '';
		const t = Date.parse(iso);
		if (Number.isNaN(t)) return '';
		return new Date(t).toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
	}
</script>

{#snippet gradeChip(grade, small = false)}
	{#if grade}
		<span
			class="grade-chip inline-flex items-center justify-center rounded-md font-bold ring-1 {small
				? 'min-w-6 px-1 py-0 text-[10px]'
				: 'min-w-7 px-1.5 py-0.5 text-[11px]'} {gradeBadgeClass(grade, isDark)}"
		>
			{grade}
		</span>
	{:else}
		<span class={isDark ? 'text-slate-500' : 'text-slate-400'}>—</span>
	{/if}
{/snippet}

{#snippet graceSuffix(suffix)}
	{#if suffix}
		<span
			class="grace-suffix block font-semibold whitespace-nowrap {isDark
				? 'text-fuchsia-300'
				: 'text-fuchsia-700'}"
		>
			{suffix}
		</span>
	{/if}
{/snippet}

{#snippet markCellContent(cell)}
	{#if cell.tone === 'medical'}
		<span
			class="inline-block rounded px-1 py-0.5 text-[10px] font-bold {isDark
				? 'bg-sky-500/20 text-sky-200'
				: 'bg-sky-100 text-sky-800'}"
		>
			ML
		</span>
	{:else if cell.tone === 'absent'}
		<span
			class="inline-block rounded px-1 py-0.5 text-[10px] font-bold {isDark
				? 'bg-rose-500/20 text-rose-200'
				: 'bg-rose-100 text-rose-700'}"
		>
			AB
		</span>
	{:else if cell.tone === 'grade' && cell.text}
		{@render gradeChip(cell.text)}
	{:else if cell.text}
		{cell.text}{@render graceSuffix(cell.graceLabel)}
	{:else if cell.tone === 'na'}
		<span class="text-[10px]">·</span>
	{:else}
		<span class="font-normal {isDark ? 'text-slate-600' : 'text-slate-400'}">—</span>
	{/if}
{/snippet}

{#snippet totalCellContent(total, isGrade = false)}
	{#if total.tone === 'medical'}
		<span class="font-bold text-sky-500">ML</span>
	{:else if total.tone === 'absent'}
		<span class="font-bold text-rose-500">AB</span>
	{:else if total.label !== ''}
		{total.label}{@render graceSuffix(total.suffix)}
	{:else}
		<span class="font-normal {isDark ? 'text-slate-600' : 'text-slate-300'}">
			{isGrade ? '' : '—'}
		</span>
	{/if}
{/snippet}

{#if !config || !student}
	<div
		class="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-5 py-6 text-center text-sm text-amber-100"
		role="status"
	>
		No result configuration is available for class <strong>{student?.class || '—'}</strong>.
	</div>
{:else if mode === 'card'}
	<!-- COMPACT CARD MODE (for future multi-student grids) -->
	<article
		class="group relative flex h-full flex-col rounded-2xl border border-white/10 bg-slate-900/75 p-5 shadow-lg shadow-black/20 backdrop-blur-xl transition duration-200 hover:border-violet-400/40 hover:bg-slate-900/95 hover:shadow-xl hover:shadow-violet-950/25"
		data-testid="result-summary-card"
	>
		{#if href}
			<!-- eslint-disable svelte/no-navigation-without-resolve -- href is resolved by parent -->
			<a
				{href}
				aria-label="View full result report for {student.name || 'student'}"
				class="absolute inset-0 z-10 rounded-2xl focus:ring-2 focus:ring-fuchsia-400/60 focus:outline-none"
			></a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		{/if}

		<div class="flex items-start gap-3">
			<div
				class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-fuchsia-600 p-0.5 text-xs font-bold text-white shadow-md"
			>
				<div class="flex size-full items-center justify-center rounded-[10px] bg-white/95 p-1">
					<img src={schoolLogo} alt="" class="size-full object-contain" loading="lazy" />
				</div>
			</div>
			<div class="min-w-0 flex-1">
				<h3 class="truncate text-base font-semibold text-white">
					{student.name || 'Unnamed student'}
				</h3>
				<p class="mt-0.5 text-xs text-slate-400">
					Adm No. <span class="font-medium text-slate-200">{student.admissionNo ?? '—'}</span>
				</p>
			</div>
			<span
				class="shrink-0 rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-200"
			>
				{formatReportClassLabel(student.class, student.section)}
			</span>
		</div>

		<div class="relative z-20 mt-4 flex flex-wrap gap-1.5">
			{#each overview.terms as t (t.id)}
				<button
					type="button"
					onclick={() => (cardTermId = t.id)}
					aria-pressed={effectiveCardTermId === t.id}
					title="{t.name}: {t.filledCount}/{t.totalCount} scholastic cells entered"
					class="rounded-lg border px-2 py-1 text-[10px] font-semibold transition {effectiveCardTermId ===
					t.id
						? 'border-fuchsia-400/60 bg-fuchsia-500/20 text-white ring-1 ring-fuchsia-400/40'
						: t.isComplete
							? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'
							: t.hasAny || t.coHasAny
								? 'border-amber-400/25 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
								: 'border-white/10 bg-white/5 text-slate-400 hover:bg-white/10'}"
				>
					{t.shortName}
				</button>
			{/each}
		</div>

		{#if cardTermModel}
			<div class="mt-3 rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2.5">
				<div
					class="flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400 uppercase"
				>
					<span>{overview.terms.find((t) => t.id === effectiveCardTermId)?.name}</span>
					<span>{cardTermModel.filledCount}/{cardTermModel.totalCount} filled</span>
				</div>
				{#if cardTermPreviewRows.some((r) => r.total.label !== '' || r.cells.some((c) => c.recorded))}
					<ul class="mt-2 space-y-1.5">
						{#each cardTermPreviewRows as row (row.id)}
							<li class="flex items-center justify-between gap-2 text-xs">
								<span class="truncate text-slate-300">{row.name}</span>
								<span class="shrink-0 font-semibold text-slate-100">
									{#if row.total.tone === 'medical'}
										<span class="text-sky-300">ML</span>
									{:else if row.total.tone === 'absent'}
										<span class="text-rose-300">AB</span>
									{:else if row.total.label !== ''}
										{row.total.label}<span class="text-fuchsia-300">{row.total.suffix}</span><span
											class="text-[10px] font-normal text-slate-500"
										>
											/{row.total.max}
										</span>
									{:else}
										<span class="font-normal text-slate-600">—</span>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
					{#if cardMarksExtra > 0}
						<p class="mt-1.5 text-[10px] text-slate-500">+{cardMarksExtra} more subjects</p>
					{/if}
				{:else}
					<p class="mt-2 text-xs text-slate-500">No marks entered in this term yet.</p>
				{/if}
				{#if cardTermModel.summary.remark}
					<p class="mt-2 truncate text-[10px] text-slate-400" title={cardTermModel.summary.remark}>
						Remark: <span class="text-slate-300">{cardTermModel.summary.remark}</span>
					</p>
				{/if}
			</div>
		{/if}

		<div class="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
			<span class="text-slate-400">
				Co-scholastic:
				{#if isKg}
					<span class="font-medium text-slate-200">
						{overview.terms.find((t) => t.id === effectiveCardTermId)?.coFilledCount ??
							0}/{cardTermModel?.coTotalCount ?? 0}
						graded
					</span>
				{:else if overview.yearlyCo}
					<span class="font-medium text-slate-200">
						{overview.yearlyCo.filled}/{overview.yearlyCo.total} graded (yearly)
					</span>
				{/if}
			</span>
			<span class="rounded-md bg-white/5 px-2 py-0.5 font-medium text-slate-300">
				{overview.startedTerms}/{overview.totalTerms} terms started
			</span>
		</div>

		<div class="mt-auto flex items-center justify-between border-t border-white/10 pt-3.5 text-xs">
			<span class="inline-flex items-center gap-1 font-semibold text-fuchsia-300">
				View Full Report
				<svg
					class="h-3.5 w-3.5 transition group-hover:translate-x-0.5"
					viewBox="0 0 20 20"
					fill="none"
					stroke="currentColor"
					stroke-width="1.8"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M4 10h12m-4-4 4 4-4 4" />
				</svg>
			</span>
			{#if result?.updatedAt && formatSavedDate(result.updatedAt)}
				<span class="text-[10px] text-slate-500">
					Saved {formatSavedDate(result.updatedAt)}
				</span>
			{/if}
		</div>
	</article>
{:else}
	<!-- FULL TWO-PART REPORT (FRONT + BACK) -->
	<div class="space-y-6 print:space-y-0" data-testid="result-viewer">
		{#if showControls}
			<div
				class="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/80 px-4 py-3 shadow-lg backdrop-blur-xl"
			>
				<div class="flex flex-wrap items-center gap-3">
					<div
						class="inline-flex rounded-xl border border-white/10 bg-slate-950/60 p-1 text-xs font-semibold"
						role="group"
						aria-label="Report table layout"
					>
						<button
							type="button"
							onclick={() => (viewMode = 'all')}
							aria-pressed={viewMode === 'all'}
							class="rounded-lg px-3 py-1.5 transition {viewMode === 'all'
								? 'bg-linear-to-r from-indigo-600 to-fuchsia-600 text-white shadow'
								: 'text-slate-300 hover:bg-white/5 hover:text-white'}"
						>
							All Terms
						</button>
						<button
							type="button"
							onclick={() => (viewMode = 'single')}
							aria-pressed={viewMode === 'single'}
							class="rounded-lg px-3 py-1.5 transition {viewMode === 'single'
								? 'bg-linear-to-r from-indigo-600 to-fuchsia-600 text-white shadow'
								: 'text-slate-300 hover:bg-white/5 hover:text-white'}"
						>
							Single Term
						</button>
					</div>

					{#if viewMode === 'single'}
						<div class="flex flex-wrap items-center gap-1.5">
							{#each overview.terms as t (t.id)}
								<button
									type="button"
									onclick={() => (selectedTerm = t.id)}
									aria-pressed={activeTermId === t.id}
									class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition {activeTermId ===
									t.id
										? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-white'
										: 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'}"
								>
									<span
										class="size-1.5 rounded-full {t.isComplete
											? 'bg-emerald-400'
											: t.hasAny
												? 'bg-amber-400'
												: 'bg-slate-500'}"
									></span>
									{t.name}
								</button>
							{/each}
						</div>
					{:else}
						<p class="hidden text-xs text-slate-400 sm:block">
							Two-page report card (Front &amp; Back) · swipe wide tables sideways on small screens
						</p>
					{/if}
				</div>

				<div
					class="inline-flex rounded-xl border border-white/10 bg-slate-950/60 p-1 text-xs font-semibold"
					role="group"
					aria-label="Sheet colour theme"
				>
					<button
						type="button"
						onclick={() => (theme = 'paper')}
						aria-pressed={theme === 'paper'}
						class="rounded-lg px-3 py-1.5 transition {theme === 'paper'
							? 'bg-amber-100 text-slate-900 shadow'
							: 'text-slate-300 hover:bg-white/5 hover:text-white'}"
					>
						Paper
					</button>
					<button
						type="button"
						onclick={() => (theme = 'dark')}
						aria-pressed={theme === 'dark'}
						class="rounded-lg px-3 py-1.5 transition {theme === 'dark'
							? 'bg-indigo-600 text-white shadow'
							: 'text-slate-300 hover:bg-white/5 hover:text-white'}"
					>
						Dark
					</button>
				</div>
			</div>
		{/if}

		<!-- ================= PAGE 1 : FRONT (SCHOLASTIC + PER-TERM RESULT) ================= -->
		<div
			class="no-print flex items-center gap-2 px-1 text-xs font-semibold tracking-wider text-slate-400 uppercase"
		>
			<span class="rounded-md bg-indigo-500/20 px-2 py-0.5 text-indigo-300">Page 1</span>
			Front · Scholastic Marks &amp; Term Results
		</div>

		<div
			class="result-sheet result-sheet-portrait result-page-front mx-auto w-full {isDark
				? 'bg-slate-900 text-slate-100 ring-white/10'
				: 'bg-[#fdfcf9] text-slate-800 ring-slate-300'} rounded-2xl shadow-2xl ring-1"
			data-testid="result-sheet"
			data-theme={theme}
		>
			<div
				class="result-inner relative box-border flex flex-col justify-between overflow-hidden rounded-2xl border-2 {isDark
					? 'border-indigo-400/25'
					: 'border-indigo-900/25'} bg-transparent {isKg ? 'inner-kg' : ''}"
			>
				<div class="page-watermark page-watermark-layer" aria-hidden="true">
					<img
						src={schoolLogo}
						alt=""
						class="page-watermark-img object-contain {isDark ? 'brightness-200 grayscale' : ''}"
					/>
				</div>

				<div class="front-head-group">
					<!-- School masthead -->
					<header class="report-masthead text-center">
						<div class="flex justify-center">
							<img
								src={schoolLogo}
								alt="Saint James School crest"
								class="crest-main h-20 w-20 object-contain drop-shadow-sm sm:h-24 sm:w-24"
							/>
						</div>
						<h2
							class="mt-2 font-serif text-2xl font-bold tracking-wide sm:text-3xl {isDark
								? 'text-white'
								: 'text-indigo-950'}"
						>
							SAINT JAMES SCHOOL
						</h2>
						<p
							class="mt-0.5 text-xs font-semibold tracking-[0.22em] sm:text-sm {isDark
								? 'text-slate-300'
								: 'text-slate-600'}"
						>
							PAURI GARHWAL (U.K.)
						</p>
						<div class="mt-3 flex flex-wrap items-center justify-center gap-2">
							<span
								class="rounded-full bg-linear-to-r from-indigo-600 to-violet-600 px-4 py-1 text-[11px] font-bold tracking-widest text-white uppercase shadow-sm"
							>
								Annual Progress Report
							</span>
							<span
								class="rounded-full border px-3.5 py-1 text-[11px] font-semibold tracking-wider {isDark
									? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
									: 'border-amber-300 bg-amber-50 text-amber-800'}"
							>
								ACADEMIC SESSION {session}
							</span>
						</div>
						<div class="masthead-class-row flex justify-center">
							<span
								class="masthead-class font-extrabold {isDark
									? 'border-indigo-400/50 bg-indigo-500/20 text-indigo-100'
									: 'border-indigo-500 bg-indigo-50 text-indigo-950'}"
								data-testid="masthead-class"
							>
								Class : {formatReportClassLabel(student.class, student.section)}
							</span>
						</div>
					</header>

					<!-- Student particulars -->
					<dl
						class="particulars-grid mt-4 grid grid-cols-1 sm:grid-cols-2"
						data-testid="particulars-grid"
					>
						<div class="particular-cell flex items-baseline gap-2">
							<dt
								class="w-28 shrink-0 text-[10px] font-bold tracking-wider text-slate-500 uppercase"
							>
								Name
							</dt>
							<dd
								class="min-w-0 flex-1 text-sm font-bold {isDark ? 'text-white' : 'text-slate-900'}"
							>
								{student.name || '—'}
							</dd>
						</div>
						<div class="particular-cell flex items-baseline gap-2">
							<dt
								class="w-28 shrink-0 text-[10px] font-bold tracking-wider text-slate-500 uppercase"
							>
								Adm No
							</dt>
							<dd
								class="min-w-0 flex-1 text-sm font-semibold {isDark
									? 'text-slate-100'
									: 'text-slate-900'}"
							>
								{student.admissionNo ?? '—'}
							</dd>
						</div>
						<div class="particular-cell flex items-baseline gap-2">
							<dt
								class="w-28 shrink-0 text-[10px] font-bold tracking-wider text-slate-500 uppercase"
							>
								Father's Name
							</dt>
							<dd
								class="min-w-0 flex-1 text-xs font-semibold sm:text-sm {isDark
									? 'text-slate-100'
									: 'text-slate-800'}"
							>
								{student.fatherName || '—'}
							</dd>
						</div>
						<div class="particular-cell flex items-baseline gap-2">
							<dt
								class="w-28 shrink-0 text-[10px] font-bold tracking-wider text-slate-500 uppercase"
							>
								Mother's Name
							</dt>
							<dd
								class="min-w-0 flex-1 text-xs font-semibold sm:text-sm {isDark
									? 'text-slate-100'
									: 'text-slate-800'}"
							>
								{student.motherName || '—'}
							</dd>
						</div>
					</dl>
				</div>

				<!-- SCHOLASTIC AREA -->
				<section aria-label="Scholastic area">
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<h3
							class="flex items-center gap-2 text-xs font-bold tracking-widest uppercase {isDark
								? 'text-cyan-300'
								: 'text-indigo-800'}"
						>
							<span class="h-3.5 w-1 rounded-full bg-linear-to-b from-indigo-500 to-fuchsia-500"
							></span>
							Scholastic Area
						</h3>
						<span class="text-[10px] {isDark ? 'text-slate-400' : 'text-slate-500'}">
							{#if viewMode === 'single' && activeTermEntry}
								{activeTermEntry.name} · {activeTermEntry.model.filledCount}/
								{activeTermEntry.model.totalCount} entered
							{:else}
								Grand Total out of {grandTotals.perSubjectMax} per subject
							{/if}
						</span>
					</div>

					<div
						class="marks-wrap relative overflow-hidden rounded-xl border {isDark
							? 'border-white/10'
							: 'border-slate-300/90'}"
					>
						<div class="relative z-10 overflow-x-auto" style="-webkit-overflow-scrolling: touch;">
							{#if viewMode === 'all'}
								<table
									class="marks-table w-full border-collapse text-center text-xs {roomyMarksClass}"
									data-testid="scholastic-table-all"
								>
									<thead>
										<tr class="border-b {isDark ? 'border-white/15' : 'border-slate-300'}">
											<th
												rowspan="2"
												scope="col"
												class="subject-col sticky left-0 z-20 min-w-[140px] border-r px-2.5 py-2 text-left text-[11px] font-bold tracking-wider uppercase {isDark
													? 'border-white/15 text-slate-200'
													: 'border-slate-300 text-slate-800'}"
											>
												Subject
											</th>
											{#each termEntries as entry, i (entry.id)}
												<th
													colspan={entry.model.exams.length + 1}
													scope="colgroup"
													class="border-b border-l-2 px-1.5 py-1.5 text-xs font-bold tracking-wider uppercase {isDark
														? 'border-white/15'
														: 'border-slate-300'} {termAccent(i, isDark)}"
												>
													{entry.name}
												</th>
											{/each}
											<th
												rowspan="2"
												scope="col"
												title="Grand Total per subject across {termEntries.length} terms (out of {grandTotals.perSubjectMax})"
												class="grand-col min-w-[62px] border-l-2 px-1.5 py-1.5 text-[10px] font-bold tracking-wider uppercase {isDark
													? 'border-white/15 bg-indigo-500/20 text-indigo-100'
													: 'border-slate-300 bg-indigo-100/65 text-indigo-950'}"
												data-testid="grand-total-header"
											>
												GRAND
												<span class="block">TOTAL</span>
												<span class="block text-xs font-extrabold">
													{grandTotals.perSubjectMax}
												</span>
											</th>
										</tr>
										<tr class="border-b {isDark ? 'border-white/15' : 'border-slate-300'}">
											{#each termEntries as entry (entry.id)}
												{#each entry.model.exams as exam (exam.id)}
													<th
														title="{entry.name} · {exam.name} (out of {exam.maxMarks})"
														class="min-w-[46px] border-r px-1 py-1 text-[10px] font-bold {isDark
															? 'border-white/10 bg-slate-800/60 text-slate-200'
															: 'border-slate-200 bg-slate-50/55 text-slate-700'}"
													>
														{getExamShortLabel(exam.id)}
														<span
															class="block text-[9px] font-semibold {isDark
																? 'text-slate-400'
																: 'text-slate-500'}"
														>
															{exam.maxMarks}
														</span>
													</th>
												{/each}
												<th
													title="{entry.name} total (out of {entry.model.maxTotal})"
													class="min-w-[52px] border-l-2 px-1 py-1 text-[10px] font-bold {isDark
														? 'border-white/15 bg-indigo-500/15 text-indigo-100'
														: 'border-slate-300 bg-indigo-50/55 text-indigo-900'}"
												>
													TOTAL
													<span class="block text-[9px] font-semibold opacity-80">
														{entry.model.maxTotal}
													</span>
												</th>
											{/each}
										</tr>
									</thead>
									<tbody>
										{#each scholasticMatrix as row (row.id)}
											<tr
												class="border-b {isDark
													? 'border-white/10'
													: 'border-slate-200'} {row.type === 'GRADE'
													? isDark
														? 'bg-violet-500/[0.04]'
														: 'bg-violet-50/30'
													: ''}"
											>
												<th
													scope="row"
													class="subject-col sticky left-0 z-10 border-r px-2.5 py-1.5 text-left text-[11px] font-semibold whitespace-nowrap {isDark
														? 'border-white/15 text-slate-100'
														: 'border-slate-300 text-slate-800'}"
												>
													{row.displayName}
												</th>
												{#each row.terms as tCells (tCells.termId)}
													{#each tCells.cells as cell (cell.examId)}
														<td
															class="border-r px-1 py-1.5 font-semibold {isDark
																? 'border-white/10'
																: 'border-slate-200'} {cell.tone === 'muted' || cell.tone === 'na'
																? isDark
																	? 'text-slate-500'
																	: 'text-slate-300'
																: ''}"
														>
															{@render markCellContent(cell)}
														</td>
													{/each}
													<td
														class="border-l-2 px-1.5 py-1.5 font-bold {isDark
															? 'border-white/15 text-indigo-100'
															: 'border-slate-300 text-indigo-950'}"
													>
														{@render totalCellContent(tCells.total)}
													</td>
												{/each}
												<td
													class="grand-col border-l-2 px-1.5 py-1.5 font-extrabold {isDark
														? 'border-white/15 text-indigo-200'
														: 'border-slate-300 text-indigo-900'}"
													data-testid="grand-total-{row.id}"
												>
													{#if row.type === 'GRADE'}
														{@render gradeChip(grandTotals.bySubject[row.id]?.grade, true)}
													{/if}
													{#if row.type !== 'GRADE'}
														{grandTotals.bySubject[row.id]?.label || '—'}{@render graceSuffix(
															grandTotals.bySubject[row.id]?.suffix
														)}
													{/if}
												</td>
											</tr>
										{/each}

										<!-- Termwise totals (marks subjects) -->
										<tr
											class="text-[11px] font-bold {isDark ? 'bg-slate-800/60' : 'bg-slate-100/60'}"
										>
											<th
												scope="row"
												class="subject-col sticky left-0 z-10 border-r px-2.5 py-2 text-left text-[10px] uppercase {isDark
													? 'border-white/15 text-slate-100'
													: 'border-slate-300 text-slate-900'}"
											>
												Termwise Total
											</th>
											{#each termEntries as entry (entry.id)}
												{#each entry.model.termTotal.examTotals as et (et.examId)}
													<td
														class="border-r px-1 py-1.5 {isDark
															? 'border-white/10'
															: 'border-slate-300'}"
													>
														{#if et.label !== ''}
															{et.label}{@render graceSuffix(et.suffix)}
														{:else}
															<span
																class="font-normal {isDark ? 'text-slate-600' : 'text-slate-400'}"
															>
																—
															</span>
														{/if}
													</td>
												{/each}
												<td
													class="border-l-2 px-1.5 py-1.5 {isDark
														? 'border-white/15 text-indigo-100'
														: 'border-slate-300 text-indigo-950'}"
												>
													{#if entry.model.termTotal.label !== ''}
														{entry.model.termTotal.label}{@render graceSuffix(
															entry.model.termTotal.suffix
														)}
													{:else}
														—
													{/if}
												</td>
											{/each}
											<td
												class="grand-col border-l-2 px-1.5 py-1.5 {isDark
													? 'border-white/15 text-indigo-200'
													: 'border-slate-300 text-indigo-950'}"
												data-testid="termwise-grand-total"
											>
												{grandTotals.marksSum ?? '—'}
											</td>
										</tr>
									</tbody>
								</table>
							{:else if activeTermEntry}
								<table
									class="marks-table w-full border-collapse text-center text-xs"
									data-testid="scholastic-table-single"
								>
									<thead>
										<tr
											class="border-b {isDark
												? 'border-white/15 bg-slate-800/60 text-slate-200'
												: 'border-slate-300 bg-slate-100/80 text-slate-800'}"
										>
											<th
												scope="col"
												class="subject-col sticky left-0 z-10 min-w-[140px] border-r px-2.5 py-2 text-left text-xs font-bold uppercase {isDark
													? 'border-white/15 text-slate-200'
													: 'border-slate-300 text-slate-800'}"
											>
												{activeTermEntry.name} · Subject
											</th>
											{#each activeTermEntry.model.exams as exam (exam.id)}
												<th
													title="{exam.name} out of {exam.maxMarks}"
													class="min-w-[64px] border-r px-2 py-2 text-[11px] font-semibold {isDark
														? 'border-white/10'
														: 'border-slate-200'}"
												>
													{getExamShortLabel(exam.id)}
													<span class="block text-[10px] font-normal opacity-70">
														/ {exam.maxMarks}
													</span>
												</th>
											{/each}
											<th
												class="min-w-[76px] px-2 py-2 text-[11px] font-bold {isDark
													? 'text-indigo-100'
													: 'text-indigo-950'}"
											>
												TOTAL
												<span class="block text-[10px] font-semibold opacity-80">
													{activeTermEntry.model.maxTotal}
												</span>
											</th>
										</tr>
									</thead>
									<tbody>
										{#each activeTermEntry.model.rows as row (row.id)}
											<tr
												class="border-b {isDark
													? 'border-white/10'
													: 'border-slate-200'} {row.type === 'GRADE'
													? isDark
														? 'bg-violet-500/[0.04]'
														: 'bg-violet-50/30'
													: ''}"
											>
												<th
													scope="row"
													class="subject-col sticky left-0 z-10 border-r px-2.5 py-2 text-left text-xs font-semibold whitespace-nowrap {isDark
														? 'border-white/15 text-slate-100'
														: 'border-slate-300 text-slate-800'}"
												>
													{row.displayName}
												</th>
												{#each row.cells as cell (cell.examId)}
													<td
														class="border-r px-2 py-2 text-sm font-semibold {isDark
															? 'border-white/10'
															: 'border-slate-200'}"
													>
														{@render markCellContent(cell)}
													</td>
												{/each}
												<td
													class="px-2 py-2 text-sm font-bold {isDark
														? 'text-indigo-100'
														: 'text-indigo-950'}"
												>
													{@render totalCellContent(row.total, row.type === 'GRADE')}
												</td>
											</tr>
										{/each}
										<tr class="text-xs font-bold {isDark ? 'bg-slate-800/60' : 'bg-slate-100/60'}">
											<th
												scope="row"
												class="subject-col sticky left-0 z-10 border-r px-2.5 py-2.5 text-left uppercase {isDark
													? 'border-white/15 text-white'
													: 'border-slate-300 text-slate-900'}"
											>
												Term Total
											</th>
											{#each activeTermEntry.model.termTotal.examTotals as et (et.examId)}
												<td
													class="border-r px-2 py-2.5 {isDark
														? 'border-white/10'
														: 'border-slate-300'}"
												>
													{et.label !== '' ? et.label : '—'}{@render graceSuffix(et.suffix)}
												</td>
											{/each}
											<td class="px-2 py-2.5 {isDark ? 'text-indigo-100' : 'text-indigo-950'}">
												{activeTermEntry.model.termTotal.label || '—'}{@render graceSuffix(
													activeTermEntry.model.termTotal.suffix
												)}
											</td>
										</tr>
									</tbody>
								</table>
							{/if}
						</div>
					</div>

					<!-- Grand total strip (e.g. 414/450, 393/600, 997/1200) -->
					<div
						class="grand-total-bar mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 {isDark
							? 'border-indigo-400/20 bg-indigo-500/10'
							: 'border-indigo-200 bg-indigo-50/55'}"
						data-testid="grand-total-bar"
					>
						<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
							<span
								class="font-bold tracking-wider uppercase {isDark
									? 'text-indigo-200'
									: 'text-indigo-900'}"
							>
								Grand Total
							</span>
							<span class="text-[10px] {isDark ? 'text-slate-400' : 'text-slate-500'}">
								Per subject out of {grandTotals.perSubjectMax} ({termEntries.length} terms)
							</span>
						</div>
						<div class="flex flex-wrap items-center gap-2.5 text-xs">
							<span
								class="rounded-lg px-2.5 py-1 font-extrabold {isDark
									? 'bg-indigo-500/25 text-indigo-100'
									: 'bg-indigo-600 text-white'}"
								data-testid="grand-total-value"
							>
								{grandTotals.marksSum !== null
									? `${grandTotals.marksSum}/${grandDenominator}`
									: `—/${grandDenominator}`}
							</span>
						</div>
					</div>
				</section>

				<!-- PER-TERM RESULT SUMMARY (separate result, % and remark for each term) -->
				<section aria-label="Per-term result and remarks">
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<h3
							class="flex items-center gap-2 text-xs font-bold tracking-widest uppercase {isDark
								? 'text-indigo-300'
								: 'text-indigo-800'}"
						>
							<span class="h-3.5 w-1 rounded-full bg-linear-to-b from-cyan-500 to-indigo-500"
							></span>
							Term Result &amp; Remarks
						</h3>
						<span class="text-[10px] {isDark ? 'text-slate-400' : 'text-slate-500'}">
							Percentage auto-calculated from term marks
						</span>
					</div>

					<div
						class="overflow-x-auto rounded-xl border {isDark
							? 'border-white/10'
							: 'border-slate-300'}"
						data-testid="term-summary-table"
					>
						<table class="w-full border-collapse text-center text-xs">
							<thead>
								<tr
									class={isDark
										? 'bg-slate-800/60 text-slate-200'
										: 'bg-slate-100/65 text-slate-800'}
								>
									<th
										scope="col"
										class="min-w-[124px] border-r px-3 py-2 text-left text-[10px] font-bold tracking-wider uppercase {isDark
											? 'border-white/10'
											: 'border-slate-200'}"
									>
										Term Summary
									</th>
									{#each termEntries as entry (entry.id)}
										<th
											scope="col"
											class="px-2 py-2 text-[11px] font-bold {viewMode === 'single' &&
											entry.id === activeTermId
												? isDark
													? 'bg-indigo-500/20 text-indigo-100'
													: 'bg-indigo-100 text-indigo-900'
												: ''}"
										>
											{entry.hint || entry.name}
											{#if entry.hint}
												<span class="block text-[9px] font-semibold opacity-70">{entry.name}</span>
											{/if}
										</th>
									{/each}
								</tr>
							</thead>
							<tbody>
								<tr class="border-t {isDark ? 'border-white/10' : 'border-slate-200'}">
									<th
										scope="row"
										class="border-r px-3 py-1.5 text-left text-[10px] font-bold uppercase {isDark
											? 'border-white/10 text-slate-300'
											: 'border-slate-200 text-slate-600'}"
									>
										Total Marks
									</th>
									{#each termEntries as entry (entry.id)}
										<td
											class="px-2 py-1.5 font-semibold {isDark
												? 'text-slate-100'
												: 'text-slate-800'}"
										>
											{#if entry.model.termTotal.value !== null}
												{entry.model.termTotal.value}<span class="font-normal opacity-60">
													/{entry.model.termTotal.max}
												</span>{#if entry.model.termTotal.grace}<span
														class="text-[10px] text-fuchsia-500"
													>
														(G{entry.model.termTotal.grace})
													</span>{/if}
											{:else}
												—
											{/if}
										</td>
									{/each}
								</tr>
								<tr class="border-t {isDark ? 'border-white/10' : 'border-slate-200'}">
									<th
										scope="row"
										class="border-r px-3 py-1.5 text-left text-[10px] font-bold uppercase {isDark
											? 'border-white/10 text-slate-300'
											: 'border-slate-200 text-slate-600'}"
									>
										Result
									</th>
									{#each termEntries as entry (entry.id)}
										<td
											class="px-2 py-1.5 font-bold {resultTextClass(
												entry.model.summary.result,
												isDark
											)}"
											data-testid="term-result-{entry.id}"
										>
											{entry.model.summary.result || '—'}
										</td>
									{/each}
								</tr>
								<tr class="border-t {isDark ? 'border-white/10' : 'border-slate-200'}">
									<th
										scope="row"
										class="border-r px-3 py-1.5 text-left text-[10px] font-bold uppercase {isDark
											? 'border-white/10 text-slate-300'
											: 'border-slate-200 text-slate-600'}"
									>
										Rank
									</th>
									{#each termEntries as entry (entry.id)}
										<td
											class="px-2 py-1.5 font-semibold {isDark
												? 'text-slate-100'
												: 'text-slate-800'}"
										>
											{entry.model.summary.rank || '—'}
										</td>
									{/each}
								</tr>
								<tr class="border-t {isDark ? 'border-white/10' : 'border-slate-200'}">
									<th
										scope="row"
										class="border-r px-3 py-1.5 text-left text-[10px] font-bold uppercase {isDark
											? 'border-white/10 text-slate-300'
											: 'border-slate-200 text-slate-600'}"
									>
										Percentage
									</th>
									{#each termEntries as entry (entry.id)}
										<td
											class="px-2 py-1.5 font-bold {isDark ? 'text-cyan-200' : 'text-indigo-900'}"
											data-testid="term-percentage-{entry.id}"
										>
											{#if entry.model.termTotal.percentageLabel}
												{entry.model.termTotal.percentageLabel}<span
													class="text-[10px] font-semibold"
												>
													%
												</span>
											{:else}
												—
											{/if}
										</td>
									{/each}
								</tr>
								<tr class="border-t {isDark ? 'border-white/10' : 'border-slate-200'}">
									<th
										scope="row"
										class="border-r px-3 py-1.5 text-left text-[10px] font-bold uppercase {isDark
											? 'border-white/10 text-slate-300'
											: 'border-slate-200 text-slate-600'}"
									>
										Attendance
									</th>
									{#each termEntries as entry (entry.id)}
										<td
											class="px-2 py-1.5 font-medium {isDark ? 'text-slate-200' : 'text-slate-700'}"
										>
											{entry.model.summary.attendance || '—'}
										</td>
									{/each}
								</tr>
								<tr class="border-t {isDark ? 'border-white/10' : 'border-slate-200'}">
									<th
										scope="row"
										class="border-r px-3 py-1.5 text-left text-[10px] font-bold uppercase {isDark
											? 'border-white/10 text-slate-300'
											: 'border-slate-200 text-slate-600'}"
									>
										Teacher's Remarks
									</th>
									{#each termEntries as entry (entry.id)}
										<td
											class="max-w-[220px] px-2.5 py-1.5 text-[11px] leading-snug font-medium whitespace-normal {isDark
												? 'text-slate-200'
												: 'text-slate-800'}"
											data-testid="remark-{entry.id}"
										>
											{entry.model.summary.remark || '—'}
										</td>
									{/each}
								</tr>
							</tbody>
						</table>
					</div>
				</section>

				<div class="front-foot-group">
					<footer class="grid grid-cols-2 gap-x-4 gap-y-5 text-center sm:grid-cols-4">
						{#each ['Date', "Class Teacher's Sign", "Principal's Sign", "Parent's Sign"] as role (role)}
							<div>
								<div
									class="mx-auto h-6 w-4/5 border-b {isDark
										? 'border-slate-600'
										: 'border-slate-400'}"
								></div>
								<p
									class="mt-1 text-[9px] font-bold tracking-wider uppercase sm:text-[10px] {isDark
										? 'text-slate-300'
										: 'text-slate-700'}"
								>
									{role}
								</p>
							</div>
						{/each}
					</footer>
				</div>
			</div>
		</div>

		<!-- ================= PAGE 2 : BACK (CO-SCHOLASTIC + PROGRESS GRAPHS) ================= -->
		<div
			class="no-print flex items-center gap-2 px-1 pt-2 text-xs font-semibold tracking-wider text-slate-400 uppercase"
		>
			<span class="rounded-md bg-fuchsia-500/20 px-2 py-0.5 text-fuchsia-300">Page 2</span>
			Back · Co-Scholastic Grading &amp; Progress Graphs
		</div>

		<div
			class="result-sheet result-sheet-portrait result-page-back mx-auto w-full {isDark
				? 'bg-slate-900 text-slate-100 ring-white/10'
				: 'bg-[#fdfcf9] text-slate-800 ring-slate-300'} rounded-2xl shadow-2xl ring-1"
			data-testid="result-sheet-back"
			data-theme={theme}
		>
			<div
				class="result-inner back-inner relative box-border flex flex-col justify-between overflow-hidden rounded-2xl border-2 {isDark
					? 'border-fuchsia-400/25'
					: 'border-fuchsia-900/20'} bg-transparent {isKg ? 'inner-kg' : ''}"
			>
				<div class="page-watermark page-watermark-layer" aria-hidden="true">
					<img
						src={schoolLogo}
						alt=""
						class="page-watermark-img object-contain {isDark ? 'brightness-200 grayscale' : ''}"
					/>
				</div>

				<!-- CO-SCHOLASTIC AREA -->
				<section aria-label="Co-scholastic area" data-testid="co-scholastic-section">
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<h3
							class="flex items-center gap-2 text-xs font-bold tracking-widest uppercase {isDark
								? 'text-fuchsia-300'
								: 'text-fuchsia-800'}"
						>
							<span class="h-3.5 w-1 rounded-full bg-linear-to-b from-fuchsia-500 to-amber-400"
							></span>
							Co-Scholastic Area
						</h3>
						<span
							class="rounded-full px-2.5 py-0.5 text-[10px] font-semibold {isDark
								? 'bg-white/5 text-slate-300'
								: 'bg-slate-100 text-slate-600'}"
						>
							{#if isKg}
								{viewMode === 'single'
									? `Term-wise · ${activeTermId ? activeTermLabel(activeTermId) : ''}`
									: 'Term-wise grades with overall grade'}
							{:else}
								Whole-year summary · {yearlyCoFilled}/{yearlyCoTotal} graded
							{/if}
						</span>
					</div>

					{#if isKg}
						{#if viewMode === 'all'}
							<div
								class="overflow-x-auto rounded-xl border {isDark
									? 'border-white/10'
									: 'border-slate-300'}"
							>
								<table class="kg-co-table w-full border-collapse text-center text-xs">
									<thead>
										<tr
											class="border-b {isDark
												? 'border-white/15 bg-slate-800/80 text-slate-200'
												: 'border-slate-300 bg-slate-100/65 text-slate-700'}"
										>
											<th scope="col" class="px-3 py-2 text-left text-[11px] font-bold uppercase">
												Subject
											</th>
											{#each termEntries as entry (entry.id)}
												<th scope="col" class="px-2 py-2 text-[11px] font-bold">
													{entry.name}
												</th>
											{/each}
											<th
												scope="col"
												class="border-l px-2 py-2 text-[11px] font-bold {isDark
													? 'border-white/15 bg-fuchsia-500/15 text-fuchsia-100'
													: 'border-slate-300 bg-fuchsia-50 text-fuchsia-900'}"
											>
												GRAND TOTAL
											</th>
										</tr>
									</thead>
									<tbody>
										{#each kgMatrix as row (row.id)}
											<tr class="border-b {isDark ? 'border-white/10' : 'border-slate-200'}">
												<th
													scope="row"
													class="px-3 py-1 text-left text-[11px] font-semibold {isDark
														? 'text-slate-200'
														: 'text-slate-700'}"
												>
													{row.name}
												</th>
												{#each row.cells as cell (cell.termId)}
													<td class="px-2 py-1">
														{#if cell.grade}
															{@render gradeChip(cell.grade)}
														{:else if cell.applicable}
															<span class={isDark ? 'text-slate-500' : 'text-slate-400'}>—</span>
														{:else}
															<span
																title="Not graded in this term"
																class={isDark ? 'text-slate-700' : 'text-slate-300'}
															>
																·
															</span>
														{/if}
													</td>
												{/each}
												<td
													class="border-l px-2 py-1 {isDark
														? 'border-white/10 bg-fuchsia-500/[0.04]'
														: 'border-slate-200 bg-fuchsia-50/40'}"
												>
													{@render gradeChip(row.grandGrade)}
												</td>
											</tr>
										{/each}
										<tr
											class="text-xs font-bold {isDark
												? 'bg-fuchsia-500/10 text-fuchsia-100'
												: 'bg-fuchsia-50 text-fuchsia-900'}"
										>
											<th
												scope="row"
												colspan={1 + termEntries.length}
												class="px-3 py-1.5 text-right text-[11px] tracking-wider uppercase"
											>
												Grand Total
											</th>
											<td
												class="border-l px-2 py-1.5 {isDark
													? 'border-white/10'
													: 'border-slate-200'}"
												data-testid="kg-co-grand-total"
											>
												{#if kgOverallCoGrade}
													<span
														class="inline-flex min-w-8 items-center justify-center rounded-md px-2 py-0.5 text-xs font-extrabold ring-1 {gradeBadgeClass(
															kgOverallCoGrade,
															isDark
														)}"
													>
														{kgOverallCoGrade}
													</span>
												{:else}
													—
												{/if}
											</td>
										</tr>
									</tbody>
								</table>
							</div>
						{:else if activeTermEntry}
							<div
								class="grid grid-cols-1 gap-2 rounded-xl border p-3 sm:grid-cols-2 {isDark
									? 'border-white/10 bg-white/[0.02]'
									: 'border-slate-200 bg-slate-50/60'}"
							>
								{#each activeTermEntry.model.coScholastic as item (item.id)}
									<div class="flex items-center justify-between gap-2 px-1 py-1">
										<span
											class="text-[11px] font-medium {isDark ? 'text-slate-200' : 'text-slate-700'}"
										>
											{item.name}
										</span>
										{@render gradeChip(item.grade)}
									</div>
								{/each}
							</div>
							{#if hiddenKgCoNames.length > 0}
								<p class="mt-1.5 text-[10px] {isDark ? 'text-slate-400' : 'text-slate-500'}">
									Not graded in {activeTermLabel(activeTermId)}: {hiddenKgCoNames.join(', ')}.
								</p>
							{/if}
						{/if}
					{:else}
						<div class="grid grid-cols-1 gap-3 md:grid-cols-2 print:grid-cols-2">
							{#each yearlyCoGroups as group (group.id)}
								<div
									class="overflow-hidden rounded-xl border {isDark
										? 'border-white/10'
										: 'border-slate-200'}"
								>
									<div
										class="co-group-head flex items-center justify-between px-3 py-2 text-[11px] font-bold tracking-wider uppercase {isDark
											? 'bg-white/5 text-slate-200'
											: 'bg-slate-100/65 text-slate-700'}"
									>
										<span>{group.name}</span>
										<span class="text-[10px] font-semibold opacity-75">
											{group.filled}/{group.total}
										</span>
									</div>
									<ul class="divide-y {isDark ? 'divide-white/5' : 'divide-slate-100'}">
										{#each group.items as item (item.label)}
											<li class="flex items-center justify-between gap-3 px-3 py-1.5">
												<span
													class="text-[11px] font-medium {isDark
														? 'text-slate-300'
														: 'text-slate-700'}"
												>
													{item.label}
												</span>
												{@render gradeChip(item.grade)}
											</li>
										{/each}
									</ul>
								</div>
							{/each}
						</div>
					{/if}
				</section>

				<!-- PROGRESS THROUGHOUT THE YEAR (single chart, no pie) -->
				<section
					aria-label="Progress charts"
					data-testid="progress-section"
					class="year-progress-section flex flex-col"
				>
					<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
						<h3
							class="flex items-center gap-2 text-xs font-bold tracking-widest uppercase {isDark
								? 'text-cyan-300'
								: 'text-cyan-800'}"
						>
							<span class="h-3.5 w-1 rounded-full bg-linear-to-b from-cyan-500 to-emerald-400"
							></span>
							Progress Throughout the Year
						</h3>
						<span class="text-[10px] {isDark ? 'text-slate-400' : 'text-slate-500'}">
							Overall percentage trend across {isKg ? 'terms' : 'assessments'}
						</span>
					</div>

					<div
						class="year-progress-panel flex flex-1 flex-col rounded-xl border {isDark
							? 'border-slate-600 bg-slate-900/50'
							: 'border-slate-400 bg-white/85'}"
						data-testid="year-progress-panel"
					>
						<div
							class="year-panel-head flex flex-wrap items-center justify-between gap-2 border-b {isDark
								? 'border-slate-700'
								: 'border-slate-200'}"
						>
							<span
								class="text-[11px] font-bold tracking-wider uppercase {isDark
									? 'text-slate-200'
									: 'text-slate-700'}"
							>
								Progress Line Graph (Overall)
							</span>
							<div class="flex flex-wrap items-center gap-2 text-[11px]">
								<span class="font-semibold {isDark ? 'text-slate-300' : 'text-slate-600'}">
									Total Marks :
									<strong class={isDark ? 'text-slate-100' : 'text-slate-900'}>
										{yearProgress.overall.value !== null
											? `${yearProgress.overall.value}/${yearProgress.overall.max}`
											: '—'}
									</strong>
								</span>
								<span
									class="rounded-md border px-2 py-0.5 font-extrabold {isDark
										? 'border-cyan-400/30 bg-cyan-500/15 text-cyan-200'
										: 'border-indigo-300 bg-indigo-50 text-indigo-900'}"
									data-testid="year-overall-percent"
								>
									Overall : {yearProgress.overall.percentLabel}
								</span>
							</div>
						</div>

						<div class="year-chart-wrap flex flex-1 items-center justify-center">
							<svg
								viewBox="0 0 {yearProgress.chart.width} {yearProgress.chart.height}"
								preserveAspectRatio="xMidYMid meet"
								class="year-progress-svg"
								role="img"
								aria-label="Progress throughout the year chart, overall {yearProgress.overall
									.percentLabel}"
								data-testid="year-progress-chart"
							>
								<!-- Horizontal gridlines & y-axis % scale -->
								{#each yearProgress.chart.gridTicks as tick (tick.pct)}
									<line
										x1={yearProgress.chart.plotLeft}
										x2={yearProgress.chart.plotRight}
										y1={tick.y}
										y2={tick.y}
										stroke={tick.pct === 0
											? isDark
												? '#64748b'
												: '#94a3b8'
											: isDark
												? '#334155'
												: '#e2e8f0'}
										stroke-width={tick.pct === 0 ? 1.5 : 1}
										stroke-dasharray={tick.pct === 0 ? undefined : '4 4'}
									/>
									<text
										x={yearProgress.chart.plotLeft - 9}
										y={tick.y + 4}
										text-anchor="end"
										font-size="11"
										font-weight={tick.pct === 0 ? 700 : 600}
										fill={isDark ? '#94a3b8' : '#64748b'}
										class="year-y-tick"
									>
										{tick.label}
									</text>
								{/each}

								<!-- Soft area wash beneath the overall progress line -->
								{#if yearProgress.chart.areaPath}
									<path
										d={yearProgress.chart.areaPath}
										fill={isDark ? '#818cf8' : '#6366f1'}
										fill-opacity={isDark ? 0.15 : 0.1}
									/>
								{/if}

								<!-- Overall progress line & markers -->
								{#if yearProgress.chart.hasLine}
									<path
										d={yearProgress.chart.linePath}
										fill="none"
										stroke={isDark ? '#a5b4fc' : '#4338ca'}
										stroke-width="3.5"
										stroke-linecap="round"
										stroke-linejoin="round"
										data-testid="year-progress-line"
									/>
								{/if}
								{#each yearProgress.chart.points as pt (pt.key)}
									<circle
										cx={pt.x}
										cy={pt.y}
										r="6.5"
										fill={isDark ? '#0f172a' : '#ffffff'}
										stroke={isDark ? '#a5b4fc' : '#4338ca'}
										stroke-width="3"
										data-testid="year-progress-point-{pt.key}"
									/>
								{/each}

								<!-- Labelled percentage pills above points (drawn on top so line never crosses text) -->
								{#each yearProgress.chart.milestones as m (m.key)}
									{#if m.hasValue}
										<g data-testid="year-point-label-{m.key}">
											<rect
												x={m.pill.x}
												y={m.pill.y}
												width={m.pill.width}
												height={m.pill.height}
												rx="11"
												fill={isDark ? '#1e293b' : '#ffffff'}
												stroke={isDark ? '#6366f1' : '#a5b4fc'}
												stroke-width="1.3"
											/>
											<text
												x={m.pill.textX}
												y={m.pill.textY}
												text-anchor="middle"
												font-size="11.5"
												font-weight="800"
												fill={isDark ? '#f8fafc' : '#1e1b4b'}
											>
												{m.labelText}
											</text>
										</g>
									{/if}
								{/each}

								<!-- X-axis milestone labels (UT1 → Half Yearly → UT2 → Annual / KG terms) -->
								{#each yearProgress.chart.milestones as m (m.key)}
									<text
										x={m.cx}
										y={m.axisY1}
										text-anchor="middle"
										font-size="13"
										font-weight="700"
										fill={m.hasValue
											? isDark
												? '#e2e8f0'
												: '#1e293b'
											: isDark
												? '#94a3b8'
												: '#64748b'}
										class="year-x-label"
										data-testid="year-axis-label-{m.key}"
									>
										{m.axisLabel}
									</text>
									<text
										x={m.cx}
										y={m.axisY2}
										text-anchor="middle"
										font-size="10.5"
										font-weight="600"
										fill={isDark ? '#94a3b8' : '#64748b'}
									>
										{m.axisMarksLabel}
									</text>
								{/each}
							</svg>
						</div>

						<!-- Bordered per-milestone stat cards -->
						<div
							class="year-term-cards grid"
							style="--term-cols: {Math.max(1, yearProgress.milestones.length)}"
						>
							{#each yearProgress.milestones as m (m.key)}
								<div
									class="year-term-card rounded-lg border {isDark
										? 'border-slate-600 bg-slate-800/50'
										: 'border-slate-300 bg-slate-50/80'}"
									data-testid="year-milestone-card-{m.key}"
								>
									<div class="flex items-center justify-between gap-1.5">
										<span class="flex min-w-0 items-center gap-1.5">
											<span class="size-2 shrink-0 rounded-full" style="background-color: {m.color}"
											></span>
											<span
												class="year-term-card-title text-[10.5px] font-bold {isDark
													? 'text-slate-100'
													: 'text-slate-800'}"
												title={m.fullName}
											>
												{m.label}
											</span>
										</span>
									</div>
									<div class="mt-1 flex items-baseline justify-between gap-1.5">
										<span
											class="text-sm font-extrabold {isDark ? 'text-cyan-200' : 'text-indigo-900'}"
										>
											{m.hasMarks ? `${m.percentLabel}%` : '—'}
										</span>
										<span
											class="text-[10px] font-semibold {isDark
												? 'text-slate-300'
												: 'text-slate-600'}"
										>
											{m.marksLabel}
										</span>
									</div>
									<div
										class="mt-0.5 flex items-center justify-between gap-1 text-[9.5px] font-semibold {isDark
											? 'text-slate-300'
											: 'text-slate-600'}"
									>
										{#if m.kind === 'term'}
											<span class="truncate {m.result ? resultTextClass(m.result, isDark) : ''}">
												{m.result || '—'}
											</span>
											<span class="shrink-0">Rank: {m.rank || '—'}</span>
										{:else}
											<span>Max / subject</span>
											<span class="shrink-0 font-bold">{m.perSubjectMax}</span>
										{/if}
									</div>
								</div>
							{/each}
						</div>
					</div>
				</section>

				<div class="back-foot-group">
					<!-- Grading scale -->
					<section aria-label="Grading scale">
						<p
							class="mb-1.5 text-[10px] font-bold tracking-wider uppercase {isDark
								? 'text-slate-400'
								: 'text-slate-500'}"
						>
							Grading Scale for Scholastic Area
						</p>
						<div class="grid grid-cols-4 gap-1.5 sm:grid-cols-8 print:grid-cols-8">
							{#each gradeScale as g (g.grade)}
								<div
									class="grade-scale-cell rounded-lg border px-1 py-1 text-center {isDark
										? 'border-white/10 bg-white/[0.03]'
										: 'border-slate-200 bg-white/70'}"
								>
									<p class="text-[9px] font-medium {isDark ? 'text-slate-400' : 'text-slate-500'}">
										{g.range}
									</p>
									<p class="text-xs font-bold {isDark ? 'text-indigo-200' : 'text-indigo-900'}">
										{g.grade}
									</p>
								</div>
							{/each}
						</div>
					</section>

					<div
						class="back-abbrev mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-[9px] sm:text-[10px] {isDark
							? 'text-slate-400'
							: 'text-slate-500'}"
					>
						<span><strong>H.W</strong> = Homework</span>
						<span aria-hidden="true">·</span>
						<span><strong>C.N</strong> = Copy Neatness</span>
						<span aria-hidden="true">·</span>
						<span><strong>ML</strong> = Medical Leave</span>
						<span aria-hidden="true">·</span>
						<span><strong>AB</strong> = Absent</span>
						<span aria-hidden="true">·</span>
						<span><strong>(Gn)</strong> = Grace marks</span>
					</div>
				</div>
			</div>
		</div>
	</div>
{/if}
