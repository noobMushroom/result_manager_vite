<script>
	import { onDestroy } from 'svelte';
	import { COSCHOLASTIC, ENTRY_STATUS, REPORT_FORMATS } from '#lib/utils/exams.js';
	import {
		buildCoScholasticPayload,
		buildResultPayload,
		buildTermPayload,
		createStudentDraft,
		createTermDraft,
		formatMarksValue,
		getClassResultConfig,
		getCoScholasticSubjectsForTerm,
		getExamsForTerm,
		getGradeOptions,
		getHiddenCoScholasticNamesForTerm,
		getReportFamily,
		isGradeExamApplicable,
		getScholasticSubjects,
		getSubjectMaxForTerm,
		getSubjectTermPreview,
		getTermLabel,
		getTermsForClass,
		getTermWarnings,
		hasNumericValue,
		isAnnualTerm,
		mergeResultDraftSources,
		mergeTermDraft,
		toIsoTimestamp
	} from '#lib/utils/result_config.js';
	import { buildTermReportModel } from '#lib/utils/result_summary.js';
	import { loadStoredDraft, saveStoredDraft } from '#lib/utils/result_draft.js';
	import { currentUser } from '#lib/firebase/auth_store.js';
	import { formatResultError } from '#lib/firebase/results.js';
	import {
		fetchStudentResultFromServer,
		saveStudentResultTermsToCloud
	} from '#lib/utils/result_live.js';

	let { student, ranks = null } = $props();

	const fieldSelect =
		'w-full appearance-none rounded-lg border bg-slate-800/90 px-2.5 py-1.5 text-xs font-semibold text-slate-100 shadow-inner shadow-black/20 outline-none transition focus:border-fuchsia-400/70 focus:ring-2 focus:ring-fuchsia-500/25';
	const marksInput =
		'w-full rounded-lg border bg-slate-950/70 px-2 py-1.5 text-center text-base font-bold text-white placeholder:text-slate-600 outline-none transition focus:border-fuchsia-400/80 focus:ring-2 focus:ring-fuchsia-500/25';
	const graceInput =
		'w-14 rounded-lg border border-violet-400/25 bg-violet-950/30 px-1.5 py-1 text-center text-xs font-semibold text-violet-100 placeholder:text-violet-300/40 outline-none transition focus:border-violet-300/70 focus:ring-2 focus:ring-violet-500/20';
	const secondaryButton =
		'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none';

	let draft = $state(createStudentDraft(student, getClassResultConfig(student?.class) ?? {}));
	let selectedTerm = $state(getTermsForClass(getClassResultConfig(student?.class))[0]?.id ?? '');
	let cloudDraft = $state(createStudentDraft(student, getClassResultConfig(student?.class) ?? {}));
	let loadedForKey = null;
	let loadToken = 0;

	let lastSavedAt = $state('');
	let saveStatus = $state('saved');
	let saveError = $state('');
	let feedback = $state('');
	let showPayloadModal = $state(false);
	let copied = $state(false);
	let modalError = $state('');
	let confirmClearTerm = $state(false);
	let confirmDiscardLocal = $state(false);

	let cloudLoading = $state(false);
	let cloudSaving = $state(false);
	let cloudLoadError = $state('');
	let cloudSaveError = $state('');
	let cloudDocExists = $state(false);
	let lastCloudSavedAt = $state('');

	let config = $derived(getClassResultConfig(student?.class));
	let family = $derived(getReportFamily(config));
	let terms = $derived(getTermsForClass(config));
	let exams = $derived(getExamsForTerm(config, selectedTerm));
	let subjects = $derived(getScholasticSubjects(config));
	let termMax = $derived(getSubjectMaxForTerm(exams));
	let coSubjects = $derived(getCoScholasticSubjectsForTerm(config, selectedTerm));
	let hiddenCoNames = $derived(getHiddenCoScholasticNamesForTerm(config, selectedTerm));
	let activeTermDraft = $derived(draft.terms?.[selectedTerm]);
	let termWarnings = $derived(
		activeTermDraft && config ? getTermWarnings(config, activeTermDraft, selectedTerm) : []
	);
	let gradeOptions = $derived(getGradeOptions());
	let currentTermMeta = $derived(terms.find((t) => t.id === selectedTerm));
	let marksSubjects = $derived(subjects.filter((s) => s.type === 'MARKS'));

	const REMARK_SUGGESTIONS = [
		'Excellent, keep it up',
		'Very good, keep it up',
		'Good, can do better',
		'Satisfactory, can do better',
		'Need to work hard',
		'Work hard'
	];
	const RESULT_SUGGESTIONS = ['PASS', 'PROMOTED'];

	let termMarksPreview = $derived.by(() => {
		if (!activeTermDraft || !config) {
			return { sum: 0, max: 0, count: 0, percentLabel: '' };
		}
		const model = buildTermReportModel(config, selectedTerm, activeTermDraft);
		const tt = model.termTotal;
		const count = model.rows.filter((r) => r.type === 'MARKS' && r.total.value !== null).length;
		return {
			sum: tt.value ?? 0,
			max: tt.max ?? 0,
			count,
			percentLabel: tt.percentageLabel
		};
	});

	let previews = $derived.by(() => {
		const map = {};
		if (!activeTermDraft) return map;
		for (const subject of subjects) {
			if (subject.type !== 'MARKS') continue;
			map[subject.id] = getSubjectTermPreview(activeTermDraft.scholastic?.[subject.id], exams);
		}
		return map;
	});

	let termProgress = $derived.by(() => {
		const stats = {};
		if (!config) return stats;
		for (const term of terms) {
			const tExams = getExamsForTerm(config, term.id);
			const tDraft = draft.terms?.[term.id];
			let filled = 0;
			let total = 0;
			for (const subject of marksSubjects) {
				for (const exam of tExams) {
					total += 1;
					const cell = tDraft?.scholastic?.[subject.id]?.[exam.id];
					if (cell && (cell.status !== 'NORMAL' || hasNumericValue(cell.marks))) filled += 1;
				}
			}
			stats[term.id] = { filled, total };
		}
		return stats;
	});

	let payloadJson = $derived.by(() => {
		if (!config || !student) return '';
		const payload = buildResultPayload(student, draft, config);
		payload.draftUpdatedAt = lastSavedAt || draft.updatedAt || null;
		return JSON.stringify(payload, null, 2);
	});

	// Compare canonical term/co-scholastic payloads against what is known to be in Firestore.
	let unsavedTermIds = $derived.by(() => {
		if (!config || !draft?.terms || !cloudDraft) return [];
		const ids = [];
		for (const term of terms) {
			const currentJson = JSON.stringify(buildTermPayload(config, term.id, draft.terms[term.id]));
			const cloudJson = JSON.stringify(
				buildTermPayload(config, term.id, cloudDraft.terms?.[term.id])
			);
			if (currentJson !== cloudJson) ids.push(term.id);
		}
		return ids;
	});
	let coScholasticUnsaved = $derived(
		Boolean(config) &&
			family !== REPORT_FORMATS.KG.id &&
			JSON.stringify(buildCoScholasticPayload(draft, config)) !==
				JSON.stringify(buildCoScholasticPayload(cloudDraft, config))
	);
	let hasUnsavedChanges = $derived(unsavedTermIds.length > 0 || coScholasticUnsaved);
	let hasExtraToSave = $derived(unsavedTermIds.length > 1);

	function unsavedSummaryText() {
		const names = unsavedTermIds.map((id) => getTermLabel(id));
		if (coScholasticUnsaved && names.length === 0) return 'yearly co-scholastic';
		return names.join(', ') + (coScholasticUnsaved ? ' + yearly co-scholastic' : '');
	}

	function selectTerm(termId) {
		selectedTerm = termId;
		confirmClearTerm = false;
	}

	function statusLabel(status) {
		return ENTRY_STATUS.find((s) => s.id === status)?.name ?? status;
	}

	function setRowStatus(subjectId, status) {
		const row = draft.terms?.[selectedTerm]?.scholastic?.[subjectId];
		if (!row) return;
		for (const exam of exams) {
			const cell = row[exam.id];
			if (cell && typeof cell === 'object') cell.status = status;
		}
		feedback = `Row status set to ${statusLabel(status)}.`;
	}

	function setColumnStatus(examId, status) {
		for (const subject of marksSubjects) {
			const cell = draft.terms?.[selectedTerm]?.scholastic?.[subject.id]?.[examId];
			if (cell && typeof cell === 'object') cell.status = status;
		}
		feedback = `Exam column marked ${status === 'NORMAL' ? 'normal' : statusLabel(status)} for ${getTermLabel(selectedTerm)}.`;
	}

	function setAllTermMarksStatus(status) {
		for (const subject of marksSubjects) {
			const row = draft.terms?.[selectedTerm]?.scholastic?.[subject.id];
			if (!row) continue;
			for (const exam of exams) {
				const cell = row[exam.id];
				if (cell && typeof cell === 'object') cell.status = status;
			}
		}
		feedback =
			status === 'NORMAL'
				? `Statuses reset to normal for ${getTermLabel(selectedTerm)} (entered marks kept).`
				: `All subjects marked ${status === 'MEDICAL' ? 'Medical (ML)' : 'Absent (AB)'} for ${getTermLabel(selectedTerm)}.`;
	}

	function clearSelectedTerm() {
		if (!config) return;
		draft.terms[selectedTerm] = createTermDraft(config, selectedTerm);
		confirmClearTerm = false;
		cloudSaveError = '';
		feedback = `${getTermLabel(selectedTerm)} draft cleared on this device. Save to Firestore to apply it there.`;
	}

	function isMarksInvalid(subjectId, examId, maxMarks) {
		const cell = draft.terms?.[selectedTerm]?.scholastic?.[subjectId]?.[examId];
		if (!cell || cell.status !== 'NORMAL' || !hasNumericValue(cell.marks)) return false;
		const value = Number(cell.marks);
		return !Number.isInteger(value) || value < 0 || value > maxMarks;
	}

	function statusSelectClass(status) {
		if (status === 'MEDICAL')
			return `${fieldSelect} border-amber-400/50 bg-amber-950/70 text-amber-100`;
		if (status === 'ABSENT')
			return `${fieldSelect} border-rose-400/50 bg-rose-950/70 text-rose-100`;
		return `${fieldSelect} border-slate-700/80`;
	}

	function gradeSelectClass(value) {
		if (value === 'ML') return `${fieldSelect} border-amber-400/50 bg-amber-950/70 text-amber-100`;
		if (value === 'AB') return `${fieldSelect} border-rose-400/50 bg-rose-950/70 text-rose-100`;
		if (value === 'A+' || value === 'A') {
			return `${fieldSelect} border-emerald-400/40 bg-emerald-950/60 text-emerald-100`;
		}
		if (value === 'B+' || value === 'B') {
			return `${fieldSelect} border-cyan-400/40 bg-cyan-950/60 text-cyan-100`;
		}
		if (value === 'C+' || value === 'C') {
			return `${fieldSelect} border-amber-300/35 bg-slate-800/90 text-amber-100`;
		}
		if (value === 'D' || value === 'E') {
			return `${fieldSelect} border-rose-400/40 bg-rose-950/50 text-rose-100`;
		}
		return `${fieldSelect} border-slate-700/80`;
	}

	function previewPillClass(tone) {
		if (tone === 'medical') return 'border-amber-400/40 bg-amber-500/10 text-amber-200';
		if (tone === 'absent') return 'border-rose-400/40 bg-rose-500/10 text-rose-200';
		if (tone === 'normal') return 'border-indigo-400/30 bg-indigo-500/10 text-indigo-100';
		return 'border-white/10 bg-white/5 text-slate-400';
	}

	function handleMarksKeydown(event) {
		if (event.key !== 'Enter') return;
		event.preventDefault();
		const current = event.currentTarget;
		const examId = current.dataset.exam;
		const tbody = current.closest('tbody');
		if (!tbody) return;
		const list = Array.from(
			tbody.querySelectorAll(`input[data-marks-input][data-exam="${examId}"]`)
		);
		const idx = list.indexOf(current);
		const target = list[idx + 1] ?? list[0];
		if (target) {
			target.focus();
			target.select();
		}
	}

	function formatTime(iso) {
		if (!iso) return '';
		const d = new Date(iso);
		return Number.isNaN(d.getTime())
			? ''
			: d.toLocaleTimeString([], {
					hour: '2-digit',
					minute: '2-digit',
					second: '2-digit'
				});
	}

	async function copyPayload() {
		copied = false;
		modalError = '';
		try {
			if (navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(payloadJson);
			} else {
				const area = document.createElement('textarea');
				area.value = payloadJson;
				area.style.position = 'fixed';
				area.style.opacity = '0';
				document.body.appendChild(area);
				area.select();
				document.execCommand('copy');
				area.remove();
			}
			copied = true;
		} catch (err) {
			console.error(err);
			modalError = err?.message || 'Could not copy JSON to clipboard.';
		}
	}

	function downloadPayload() {
		modalError = '';
		try {
			const blob = new Blob([payloadJson], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			const safeName = String(student?.name || student?.id || 'student')
				.trim()
				.replace(/[^a-z0-9]+/gi, '-')
				.toLowerCase();
			link.href = url;
			link.download = `result-${student?.class || 'class'}-${safeName}.json`;
			document.body.appendChild(link);
			link.click();
			link.remove();
			URL.revokeObjectURL(url);
		} catch (err) {
			console.error(err);
			modalError = err?.message || 'Could not download JSON file.';
		}
	}

	function handleWindowKeydown(event) {
		if (event.key === 'Escape' && showPayloadModal) showPayloadModal = false;
	}

	let initialReadyKey = $state('');
	let pendingDraftSave = null;
	// Plain (non-reactive) baselines so syncing never bumps timestamps or loops the auto-save effect.
	let lastTermContents = {};
	let lastTermTimestamps = {};
	let lastCoContent = '';
	let lastCoTimestamp = null;

	function currentLoadKey() {
		return `${student?.id ?? ''}:${$currentUser?.uid ?? 'anon'}`;
	}

	function captureDraftBaseline(sourceDraft) {
		lastTermContents = {};
		lastTermTimestamps = {};
		for (const [tId, term] of Object.entries(sourceDraft?.terms ?? {})) {
			lastTermContents[tId] = JSON.stringify(term);
			lastTermTimestamps[tId] = sourceDraft?.termUpdatedAt?.[tId] ?? null;
		}
		lastCoContent = sourceDraft?.coScholastic ? JSON.stringify(sourceDraft.coScholastic) : '';
		lastCoTimestamp = sourceDraft?.coUpdatedAt ?? null;
	}

	function persistRecordNow(record) {
		saveStoredDraft(record.studentId, record);
		if (record.studentId === student?.id) {
			lastSavedAt = record.updatedAt ?? '';
			saveStatus = 'saved';
			saveError = '';
		}
	}

	function handlePersistError(err, studentId) {
		console.error(err);
		if (studentId === student?.id) {
			saveStatus = 'error';
			saveError = err?.message || 'Could not save draft on this device.';
		}
	}

	function persistPendingDraft(entry) {
		persistRecordNow(entry.record);
		lastTermContents = entry.termContents;
		lastTermTimestamps = entry.nextTermTimestamps;
		lastCoContent = entry.coContent;
		lastCoTimestamp = entry.nextCoTimestamp;
		if (pendingDraftSave === entry) pendingDraftSave = null;
	}

	function flushPendingDraft() {
		const entry = pendingDraftSave;
		if (!entry) return;
		pendingDraftSave = null;
		try {
			persistRecordNow(entry.record);
			lastTermContents = entry.termContents;
			lastTermTimestamps = entry.nextTermTimestamps;
			lastCoContent = entry.coContent;
			lastCoTimestamp = entry.nextCoTimestamp;
		} catch (err) {
			handlePersistError(err, entry.studentId);
		}
	}

	async function loadInitialData(id, cfg, stu, uid, token, key) {
		cloudLoading = true;
		cloudLoadError = '';
		cloudSaveError = '';
		confirmClearTerm = false;
		confirmDiscardLocal = false;
		showPayloadModal = false;
		feedback = '';

		const stored = loadStoredDraft(id);
		let cloud = null;
		if (uid) {
			try {
				cloud = await fetchStudentResultFromServer(id);
			} catch (err) {
				console.error(err);
				if (token === loadToken) cloudLoadError = formatResultError(err);
			}
		}
		if (token !== loadToken) return;

		cloudDocExists = Boolean(cloud);
		lastCloudSavedAt = toIsoTimestamp(cloud?.updatedAt) ?? '';

		const mergedPair = mergeResultDraftSources(stu, cfg, stored, cloud);
		cloudDraft = mergedPair.cloudDraft;
		const nextDraft = mergedPair.draft;
		captureDraftBaseline(nextDraft);
		draft = nextDraft;

		const termIds = getTermsForClass(cfg).map((t) => t.id);
		if (!termIds.includes(selectedTerm)) selectedTerm = termIds[0] ?? '';
		lastSavedAt = nextDraft.updatedAt ?? '';
		saveStatus = 'saved';
		saveError = '';

		try {
			const allTs = Object.values(nextDraft.termUpdatedAt ?? {}).filter(Boolean);
			if (nextDraft.coUpdatedAt) allTs.push(nextDraft.coUpdatedAt);
			persistRecordNow({
				...JSON.parse(JSON.stringify(nextDraft)),
				updatedAt: allTs.length > 0 ? allTs.sort().at(-1) : (nextDraft.updatedAt ?? null)
			});
		} catch (err) {
			handlePersistError(err, id);
		}

		cloudLoading = false;
		initialReadyKey = key;
	}

	async function reloadCloudForCurrentStudent() {
		if (!student?.id || !config || cloudLoading) return;
		flushPendingDraft();
		loadedForKey = '';
		initialReadyKey = '';
		const id = student.id;
		const key = currentLoadKey();
		loadedForKey = key;
		const token = ++loadToken;
		await loadInitialData(id, config, student, $currentUser?.uid ?? null, token, key);
	}

	function discardLocalChanges() {
		if (!config || !student?.id) return;
		pendingDraftSave = null;
		const nextDraft = JSON.parse(JSON.stringify(cloudDraft));
		nextDraft.studentId = student.id;
		nextDraft.class = student.class ?? '';
		nextDraft.section = student.section || 'None';
		const allTs = Object.values(nextDraft.termUpdatedAt ?? {}).filter(Boolean);
		if (nextDraft.coUpdatedAt) allTs.push(nextDraft.coUpdatedAt);
		nextDraft.updatedAt = allTs.length > 0 ? allTs.sort().at(-1) : null;

		captureDraftBaseline(nextDraft);
		draft = nextDraft;
		try {
			persistRecordNow(nextDraft);
		} catch (err) {
			handlePersistError(err, student.id);
		}
		confirmDiscardLocal = false;
		cloudSaveError = '';
		feedback = cloudDocExists
			? 'Local draft replaced with saved Firestore data.'
			: 'Local draft cleared (nothing is saved in Firestore for this student yet).';
	}

	async function saveTermsToCloud(termIdsToSave) {
		if (!config || !student?.id || cloudSaving || cloudLoading) return;
		if (!$currentUser) {
			cloudSaveError = 'You must be signed in to save results to Firestore.';
			return;
		}
		const ids = termIdsToSave.filter((id) => terms.some((t) => t.id === id));
		if (ids.length === 0 && !(family !== REPORT_FORMATS.KG.id)) return;
		const effectiveIds = ids.length > 0 ? ids : [selectedTerm];

		const badTerms = effectiveIds.filter(
			(id) => getTermWarnings(config, draft.terms?.[id], id).length > 0
		);
		if (badTerms.length > 0) {
			cloudSaveError = `Fix the marks/grace warnings before saving: ${badTerms
				.map(getTermLabel)
				.join(', ')}.`;
			return;
		}

		cloudSaving = true;
		cloudSaveError = '';
		feedback = '';
		flushPendingDraft();

		const termsPayloads = {};
		for (const id of effectiveIds) {
			termsPayloads[id] = buildTermPayload(config, id, draft.terms[id]);
		}
		const coPayload = buildCoScholasticPayload(draft, config);

		try {
			const nowIso = await saveStudentResultTermsToCloud({
				student,
				reportFamily: family,
				termsPayloads,
				coScholasticPayload: coPayload,
				user: $currentUser
			});

			for (const id of effectiveIds) {
				cloudDraft.terms[id] = mergeTermDraft(config, id, termsPayloads[id]);
				cloudDraft.termUpdatedAt[id] = nowIso;
			}
			if (coPayload) {
				cloudDraft.coScholastic = JSON.parse(JSON.stringify(coPayload));
				cloudDraft.coUpdatedAt = nowIso;
			}

			cloudDocExists = true;
			lastCloudSavedAt = nowIso;

			// Update local timestamps for what we just saved without touching unsaved terms' timestamps.
			const mergedTs = { ...draft.termUpdatedAt };
			for (const id of effectiveIds) mergedTs[id] = nowIso;
			const nextCoTs = coPayload ? nowIso : (draft.coUpdatedAt ?? null);
			draft.termUpdatedAt = mergedTs;
			draft.coUpdatedAt = nextCoTs;

			const snapshot = JSON.parse(JSON.stringify(draft));
			const allTs = Object.values(mergedTs).filter(Boolean);
			if (nextCoTs) allTs.push(nextCoTs);
			const record = {
				...snapshot,
				updatedAt: allTs.length > 0 ? allTs.sort().at(-1) : nowIso
			};
			captureDraftBaseline(record);
			try {
				persistRecordNow(record);
			} catch (err) {
				handlePersistError(err, student.id);
			}

			feedback =
				effectiveIds.length === 1
					? `${getTermLabel(effectiveIds[0])}${coPayload ? ' marks and yearly co-scholastic' : ''} saved to Firestore.`
					: `${effectiveIds.map(getTermLabel).join(', ')} saved to Firestore.`;
		} catch (err) {
			console.error(err);
			cloudSaveError = formatResultError(err);
		} finally {
			cloudSaving = false;
		}
	}

	function handleRetryCloud() {
		reloadCloudForCurrentStudent();
	}

	$effect(() => {
		const id = student?.id;
		const cfg = config;
		const stu = student;
		const uid = $currentUser?.uid ?? null;
		if (!id || !cfg || !stu) return;
		const key = `${id}:${uid ?? 'anon'}`;
		if (key === loadedForKey) return;
		flushPendingDraft();
		loadedForKey = key;
		const token = ++loadToken;
		initialReadyKey = '';
		void loadInitialData(id, cfg, stu, uid, token, key);
	});

	$effect(() => {
		if (!student?.id || !config || !draft?.terms || initialReadyKey !== currentLoadKey()) return;
		const sId = student.id;
		const termsSnap = JSON.parse(JSON.stringify(draft.terms));
		const coSnap = draft.coScholastic ? JSON.parse(JSON.stringify(draft.coScholastic)) : undefined;
		const now = new Date().toISOString();
		const termContents = {};
		const nextTermTimestamps = { ...lastTermTimestamps };

		for (const [tId, term] of Object.entries(termsSnap)) {
			const content = JSON.stringify(term);
			termContents[tId] = content;
			if (content !== lastTermContents[tId]) nextTermTimestamps[tId] = now;
		}
		const coContent = coSnap ? JSON.stringify(coSnap) : '';
		const nextCoTimestamp = coContent !== lastCoContent ? now : lastCoTimestamp;

		const allTs = Object.values(nextTermTimestamps).filter(Boolean);
		if (nextCoTimestamp) allTs.push(nextCoTimestamp);
		const record = {
			studentId: sId,
			class: student.class ?? '',
			section: student.section || 'None',
			updatedAt: allTs.length > 0 ? allTs.sort().at(-1) : null,
			termUpdatedAt: nextTermTimestamps,
			coUpdatedAt: nextCoTimestamp,
			terms: termsSnap
		};
		if (coSnap !== undefined) record.coScholastic = coSnap;
		const entry = {
			studentId: sId,
			record,
			termContents,
			nextTermTimestamps,
			coContent,
			nextCoTimestamp
		};
		pendingDraftSave = entry;
		const timeout = setTimeout(() => {
			try {
				persistPendingDraft(entry);
			} catch (err) {
				if (pendingDraftSave === entry) pendingDraftSave = null;
				handlePersistError(err, entry.studentId);
			}
		}, 250);
		return () => clearTimeout(timeout);
	});

	$effect(() => {
		const handlePageHide = () => flushPendingDraft();
		window.addEventListener('pagehide', handlePageHide);
		return () => window.removeEventListener('pagehide', handlePageHide);
	});

	onDestroy(() => {
		flushPendingDraft();
	});
</script>

<svelte:window onkeydown={handleWindowKeydown} />

{#snippet marksEditor(subjectId, examId, subjectName, examName, maxMarks)}
	<div class="mx-auto w-full max-w-[122px] space-y-1.5">
		<select
			aria-label="{subjectName} status in {examName}"
			bind:value={draft.terms[selectedTerm].scholastic[subjectId][examId].status}
			class={statusSelectClass(draft.terms[selectedTerm].scholastic[subjectId][examId].status)}
		>
			{#each ENTRY_STATUS as status (status.id)}
				<option value={status.id}>{status.id === 'NORMAL' ? 'Marks' : status.short}</option>
			{/each}
		</select>

		{#if draft.terms[selectedTerm].scholastic[subjectId][examId].status === 'NORMAL'}
			<input
				type="text"
				inputmode="numeric"
				pattern="[0-9]*"
				maxlength="3"
				data-marks-input
				data-exam={examId}
				aria-label="{subjectName} marks in {examName} out of {maxMarks}"
				placeholder="—"
				bind:value={draft.terms[selectedTerm].scholastic[subjectId][examId].marks}
				onkeydown={handleMarksKeydown}
				aria-invalid={isMarksInvalid(subjectId, examId, maxMarks)}
				class="{marksInput} {isMarksInvalid(subjectId, examId, maxMarks)
					? 'border-rose-400/70 ring-1 ring-rose-500/30'
					: 'border-slate-700/80'}"
			/>
			<div class="flex items-center justify-between gap-1.5">
				<label
					class="flex items-center gap-1 text-[10px] font-medium text-violet-200/80"
					title="Grace marks — shown inline as 28*(G7) and added into totals"
				>
					<span>G</span>
					<input
						type="text"
						inputmode="numeric"
						pattern="[0-9]*"
						maxlength="2"
						aria-label="{subjectName} grace marks in {examName}"
						placeholder="0"
						bind:value={draft.terms[selectedTerm].scholastic[subjectId][examId].grace}
						class={graceInput}
					/>
				</label>
				{#if formatMarksValue(draft.terms[selectedTerm].scholastic[subjectId][examId].marks, draft.terms[selectedTerm].scholastic[subjectId][examId].grace)}
					<span
						class="truncate font-mono text-[10px] font-semibold text-violet-300"
						title="How marks with grace appear on the result"
					>
						{formatMarksValue(
							draft.terms[selectedTerm].scholastic[subjectId][examId].marks,
							draft.terms[selectedTerm].scholastic[subjectId][examId].grace
						)}
					</span>
				{/if}
			</div>
		{:else if draft.terms[selectedTerm].scholastic[subjectId][examId].status === 'MEDICAL'}
			<div
				class="rounded-lg border border-amber-400/25 bg-amber-500/10 py-2 text-center text-xs font-bold text-amber-200"
			>
				ML · Medical
			</div>
		{:else}
			<div
				class="rounded-lg border border-rose-400/25 bg-rose-500/10 py-2 text-center text-xs font-bold text-rose-200"
			>
				AB · Absent
			</div>
		{/if}
	</div>
{/snippet}

<div class="space-y-6" data-report-family={family}>
	<!-- Term selector & local draft status -->
	<section
		class="rounded-2xl border border-indigo-400/20 bg-linear-to-r from-indigo-950/60 via-slate-900/80 to-fuchsia-950/50 p-4 shadow-xl shadow-black/20 backdrop-blur-xl sm:p-5"
	>
		<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
			<div class="flex items-start gap-3">
				<div
					class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300 ring-1 ring-indigo-400/25"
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
						<path d="M12 3v12m0 0-4-4m4 4 4-4" />
						<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
					</svg>
				</div>
				<div>
					<h2 class="text-sm font-semibold text-white">Marks Entry · Fill one term at a time</h2>
					<p class="mt-0.5 max-w-3xl text-xs leading-relaxed text-slate-300">
						Drafts auto-save on this device. Saving to Firestore writes to
						<code class="text-fuchsia-200">results/{student?.id}</code> — only the selected term is updated,
						so other terms in the cloud are never overwritten.
					</p>
				</div>
			</div>

			<div class="flex flex-wrap items-center gap-2 text-xs">
				{#if saveStatus === 'error'}
					<span
						role="alert"
						class="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 font-medium text-rose-200"
					>
						{saveError || 'Draft could not be saved locally.'}
					</span>
				{:else}
					<span
						class="inline-flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 font-medium text-emerald-200"
					>
						<span class="size-2 rounded-full bg-emerald-400"></span>
						{lastSavedAt ? `Local draft saved · ${formatTime(lastSavedAt)}` : 'Local draft ready'}
					</span>
				{/if}

				{#if cloudLoading}
					<span
						class="inline-flex items-center gap-2 rounded-xl border border-indigo-400/30 bg-indigo-500/10 px-3 py-2 font-medium text-indigo-200"
					>
						<span class="size-2 animate-pulse rounded-full bg-indigo-400"></span>
						Syncing with Firestore…
					</span>
				{:else if hasUnsavedChanges}
					<span
						class="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 font-medium text-amber-200"
					>
						<span class="size-2 rounded-full bg-amber-400"></span>
						Unsaved in Firestore: {unsavedSummaryText()}
					</span>
				{:else if cloudDocExists}
					<span
						class="inline-flex items-center gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 font-medium text-cyan-200"
					>
						<span class="size-2 rounded-full bg-cyan-400"></span>
						In sync with Firestore{lastCloudSavedAt ? ` · ${formatTime(lastCloudSavedAt)}` : ''}
					</span>
				{:else}
					<span
						class="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-medium text-slate-300"
					>
						<span class="size-2 rounded-full bg-slate-500"></span>
						Not saved to Firestore yet
					</span>
				{/if}
				{#if $currentUser}
					<button
						type="button"
						onclick={handleRetryCloud}
						disabled={cloudLoading || cloudSaving}
						class="{secondaryButton} disabled:cursor-not-allowed disabled:opacity-40"
					>
						↻ Reload from Firestore
					</button>
				{/if}
				<button
					type="button"
					onclick={() => {
						modalError = '';
						showPayloadModal = true;
					}}
					class={secondaryButton}
				>
					<svg
						class="h-3.5 w-3.5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="1.8"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M8 6l-4 4 4 4M12 6l4 4-4 4" />
					</svg>
					View / Export JSON
				</button>
			</div>
		</div>

		{#if cloudLoadError}
			<div
				role="alert"
				class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-100"
			>
				<div>
					<p class="font-semibold">Could not load saved results from Firestore</p>
					<p class="mt-0.5 break-words text-rose-200/90">{cloudLoadError}</p>
					<p class="mt-1 text-rose-200/75">
						Your local draft on this device is safe. You can retry or still try saving below.
					</p>
				</div>
				<button
					type="button"
					onclick={handleRetryCloud}
					disabled={cloudLoading}
					class="{secondaryButton} disabled:cursor-not-allowed disabled:opacity-50"
				>
					Retry
				</button>
			</div>
		{:else if !$currentUser}
			<p
				class="mt-4 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100"
			>
				You are signed out — drafts still save on this device, but sign in to load and save results
				in Firestore.
			</p>
		{/if}

		<div class="mt-4 border-t border-white/10 pt-4">
			<p class="mb-2.5 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
				Select term
			</p>
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
				{#each terms as term (term.id)}
					<button
						type="button"
						onclick={() => selectTerm(term.id)}
						aria-pressed={selectedTerm === term.id}
						class="group flex flex-col items-start rounded-xl border px-3.5 py-3 text-left transition duration-200 focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none {selectedTerm ===
						term.id
							? 'border-fuchsia-400/60 bg-linear-to-br from-indigo-600/30 to-fuchsia-600/30 shadow-lg shadow-fuchsia-950/30'
							: 'border-white/10 bg-slate-900/60 hover:border-white/25 hover:bg-white/5'}"
					>
						<span class="flex w-full items-center justify-between gap-2">
							<span
								class="text-xs font-bold tracking-wide {selectedTerm === term.id
									? 'text-white'
									: 'text-slate-200'}"
							>
								{term.name}
							</span>
							<span class="flex items-center gap-1.5">
								{#if initialReadyKey === currentLoadKey() && unsavedTermIds.includes(term.id)}
									<span
										class="size-2 rounded-full bg-amber-400"
										title="Has changes not yet saved to Firestore"
										aria-label="{term.name} has unsaved Firestore changes"
									></span>
								{/if}
								<span
									class="rounded-md px-1.5 py-0.5 text-[10px] font-semibold {(termProgress[term.id]
										?.filled ?? 0) >= (termProgress[term.id]?.total ?? 1) &&
									(termProgress[term.id]?.total ?? 0) > 0
										? 'bg-emerald-500/15 text-emerald-200'
										: 'bg-white/5 text-slate-400'}"
								>
									{termProgress[term.id]?.filled ?? 0}/{termProgress[term.id]?.total ?? 0}
								</span>
							</span>
						</span>
						<span class="mt-0.5 text-[11px] text-slate-400">
							{term.hint || 'Examination'}
						</span>
					</button>
				{/each}
			</div>
		</div>

		<!-- Legend -->
		<div
			class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/5 bg-slate-950/40 px-3.5 py-2.5 text-xs text-slate-300"
		>
			<span class="font-semibold text-slate-200">Legend:</span>
			<span class="inline-flex items-center gap-1.5">
				<span
					class="rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-200"
				>
					ML
				</span>
				Medical Leave
			</span>
			<span class="inline-flex items-center gap-1.5">
				<span
					class="rounded-md border border-rose-400/40 bg-rose-500/15 px-1.5 py-0.5 text-[11px] font-bold text-rose-200"
				>
					AB
				</span>
				Absent
			</span>
			<span class="inline-flex items-center gap-1.5">
				<span
					class="rounded-md border border-violet-400/40 bg-violet-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-violet-200"
				>
					28*(G7)
				</span>
				Marks with grace (added in total)
			</span>
			<span class="text-slate-400">Press Enter in a marks box to jump to the next subject.</span>
		</div>
	</section>

	{#if config && initialReadyKey !== currentLoadKey()}
		<section
			role="status"
			class="flex items-center justify-center gap-3 rounded-2xl border border-indigo-400/25 bg-slate-900/70 px-6 py-16 text-sm font-medium text-indigo-200 backdrop-blur-xl"
		>
			<span class="size-2.5 animate-ping rounded-full bg-indigo-400"></span>
			Loading saved results from Firestore and this device…
		</section>
	{:else if config && activeTermDraft}
		<!-- Scholastic area -->
		<section
			class="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-xl shadow-black/20 backdrop-blur-xl"
		>
			<div
				class="flex flex-col gap-4 border-b border-white/10 bg-linear-to-r from-cyan-500/10 via-indigo-500/10 to-transparent p-5 lg:flex-row lg:items-center lg:justify-between"
			>
				<div class="flex items-start gap-3">
					<div
						class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25"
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
							<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
							<path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20v3H6.5" />
						</svg>
					</div>
					<div>
						<div class="flex flex-wrap items-center gap-2">
							<h3 class="text-base font-bold tracking-wide text-white">SCHOLASTIC AREA</h3>
							<span
								class="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200"
							>
								{currentTermMeta?.name}
							</span>
							<span
								class="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200"
							>
								Max {termMax} per subject
							</span>
						</div>
						<p class="mt-1 text-xs text-slate-400">
							{family === REPORT_FORMATS.KG.id
								? 'Enter WRITT, H.W and C.N marks for each subject in this term.'
								: 'Enter marks per exam component below, or pick a grade for (G) subjects.'}
						</p>
					</div>
				</div>

				<div class="flex flex-wrap items-center gap-2">
					<span class="text-[11px] font-medium text-slate-400">Quick set term:</span>
					<button
						type="button"
						onclick={() => setAllTermMarksStatus('MEDICAL')}
						class="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
					>
						All ML
					</button>
					<button
						type="button"
						onclick={() => setAllTermMarksStatus('ABSENT')}
						class="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
					>
						All AB
					</button>
					<button
						type="button"
						onclick={() => setAllTermMarksStatus('NORMAL')}
						class="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
					>
						Reset statuses
					</button>
				</div>
			</div>

			{#if termWarnings.length > 0}
				<div
					role="alert"
					class="mx-5 mt-4 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-100"
				>
					<p class="font-semibold">
						Please check {termWarnings.length} value{termWarnings.length === 1 ? '' : 's'} outside range
					</p>
					<ul class="mt-1.5 max-h-32 space-y-1 overflow-y-auto pr-2 text-amber-100/85">
						{#each termWarnings as warning, index (index)}
							<li>• {warning}</li>
						{/each}
					</ul>
				</div>
			{/if}

			<div class="overflow-x-auto">
				<table class="w-full min-w-[470px] border-collapse text-left sm:min-w-[560px]">
					<thead>
						<tr class="border-b border-white/10 bg-slate-950/50">
							<th
								scope="col"
								class="sticky left-0 z-10 min-w-[108px] bg-slate-950 px-2 py-2.5 text-[11px] font-semibold tracking-wider text-slate-300 uppercase sm:min-w-[180px] sm:px-4 sm:py-3 sm:text-xs"
							>
								Subject
							</th>
							{#each exams as exam (exam.id)}
								<th
									scope="col"
									class="min-w-[110px] px-1.5 py-2.5 text-center align-top sm:min-w-[128px] sm:px-2 sm:py-3"
								>
									<div class="text-xs font-bold tracking-wide text-white">{exam.name}</div>
									<div class="mt-1 text-[11px] font-semibold text-cyan-300">
										Max {exam.maxMarks}
									</div>
									<div class="mt-1.5 flex items-center justify-center gap-1.5 text-[10px]">
										<button
											type="button"
											onclick={() => setColumnStatus(exam.id, 'MEDICAL')}
											title="Set whole {exam.name} column to Medical (ML)"
											class="rounded px-1.5 py-0.5 font-semibold text-amber-300/80 transition hover:bg-amber-500/15 hover:text-amber-200"
										>
											ML all
										</button>
										<button
											type="button"
											onclick={() => setColumnStatus(exam.id, 'ABSENT')}
											title="Set whole {exam.name} column to Absent (AB)"
											class="rounded px-1.5 py-0.5 font-semibold text-rose-300/80 transition hover:bg-rose-500/15 hover:text-rose-200"
										>
											AB all
										</button>
									</div>
								</th>
							{/each}
							<th
								scope="col"
								class="min-w-[100px] px-2 py-3 text-center align-top text-xs font-semibold tracking-wider text-slate-300 uppercase"
							>
								<div>Term Total</div>
								<div class="mt-1 text-[10px] font-normal text-slate-500 normal-case">
									Preview only
								</div>
							</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-white/5">
						{#each subjects as subject (subject.id)}
							<tr class="transition hover:bg-white/[0.02]">
								<th
									scope="row"
									class="sticky left-0 z-10 bg-slate-900 px-2 py-2.5 text-left align-middle sm:px-4 sm:py-3"
								>
									<div class="flex items-center gap-1.5">
										<span class="text-[11px] font-semibold text-slate-100 sm:text-xs">
											{subject.name}
										</span>
										{#if subject.type === 'GRADE'}
											<span
												class="rounded bg-fuchsia-500/15 px-1.5 py-0.5 text-[10px] font-bold text-fuchsia-200"
											>
												(G)
											</span>
										{/if}
									</div>
									{#if subject.type === 'MARKS'}
										<div class="mt-1.5 flex items-center gap-1.5 text-[10px]">
											<button
												type="button"
												onclick={() => setRowStatus(subject.id, 'MEDICAL')}
												title="Set {subject.name} row to Medical (ML)"
												class="rounded border border-amber-400/20 bg-amber-500/5 px-1.5 py-0.5 font-semibold text-amber-200/90 transition hover:bg-amber-500/20"
											>
												ML
											</button>
											<button
												type="button"
												onclick={() => setRowStatus(subject.id, 'ABSENT')}
												title="Set {subject.name} row to Absent (AB)"
												class="rounded border border-rose-400/20 bg-rose-500/5 px-1.5 py-0.5 font-semibold text-rose-200/90 transition hover:bg-rose-500/20"
											>
												AB
											</button>
											<button
												type="button"
												onclick={() => setRowStatus(subject.id, 'NORMAL')}
												title="Reset {subject.name} row status to marks"
												class="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-medium text-slate-300 transition hover:bg-white/10"
											>
												Marks
											</button>
										</div>
									{/if}
								</th>

								{#each exams as exam (exam.id)}
									<td class="px-2 py-3 align-middle">
										{#if subject.type === 'GRADE'}
											{#if isGradeExamApplicable(subject.id, exam.id)}
												<div class="mx-auto w-full max-w-[116px]">
													<select
														aria-label="{subject.name} grade for {exam.name}"
														bind:value={draft.terms[selectedTerm].scholastic[subject.id][exam.id]}
														class={gradeSelectClass(
															draft.terms[selectedTerm].scholastic[subject.id][exam.id]
														)}
													>
														{#each gradeOptions as opt (opt.value)}
															<option value={opt.value}>{opt.label}</option>
														{/each}
													</select>
												</div>
											{:else}
												<div class="py-2 text-center text-xs text-slate-600" aria-hidden="true">
													—
												</div>
											{/if}
										{:else}
											{@render marksEditor(
												subject.id,
												exam.id,
												subject.name,
												exam.name,
												exam.maxMarks
											)}
										{/if}
									</td>
								{/each}

								<td class="px-3 py-3 text-center align-middle">
									{#if subject.type === 'MARKS'}
										<span
											class="inline-flex flex-wrap items-center justify-center rounded-xl border px-2.5 py-1 font-mono text-xs font-bold {previewPillClass(
												previews[subject.id]?.tone
											)}"
										>
											{previews[subject.id]?.label}{previews[subject.id]?.suffix}
										</span>
										{#if previews[subject.id]?.tone === 'normal' && (previews[subject.id]?.filled ?? 0) < exams.length}
											<div class="mt-1 text-[10px] text-slate-500">
												{previews[subject.id]?.filled}/{exams.length} filled
											</div>
										{/if}
									{:else}
										<span class="text-xs text-slate-600">—</span>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			<div class="border-t border-white/10 bg-slate-950/30 px-5 py-3 text-xs text-slate-400">
				Term Total and Percentage are live previews from entered marks to help cross-check while
				typing. Official pass/fail and rank promotion rules will be added in the calculations step.
			</div>
		</section>

		<!-- Term result summary & teacher's remark (saved per term) -->
		<section
			class="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-xl shadow-black/20 backdrop-blur-xl"
			data-testid="term-summary-entry"
		>
			<div
				class="border-b border-white/10 bg-linear-to-r from-cyan-500/10 via-indigo-500/10 to-transparent p-5"
			>
				<div class="flex flex-wrap items-center gap-2">
					<h3 class="text-base font-bold tracking-wide text-white">
						RESULT, REMARK &amp; ATTENDANCE
					</h3>
					<span
						class="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-200"
					>
						{currentTermMeta?.name}
					</span>
				</div>
				<p class="mt-1 text-xs text-slate-400">
					Each term has its own Result, Percentage, Remark and auto-calculated class Rank.
					Attendance is recorded only in the Annual term.
				</p>
			</div>

			<div class="space-y-5 p-5">
				<!-- Teacher's remark -->
				<div>
					<label
						for="term-remark"
						class="block text-xs font-semibold tracking-wider text-slate-300 uppercase"
					>
						Teacher's Remark · {currentTermMeta?.name}
					</label>
					<textarea
						id="term-remark"
						rows="2"
						data-testid="term-remark-input"
						bind:value={draft.terms[selectedTerm].remark}
						placeholder="e.g. Excellent, keep it up"
						class="mt-2 w-full rounded-xl border border-slate-700/80 bg-slate-950/60 px-3.5 py-2.5 text-sm text-slate-100 transition outline-none placeholder:text-slate-500 focus:border-fuchsia-400/70 focus:ring-2 focus:ring-fuchsia-500/20"
					></textarea>
					<div class="mt-2.5 flex flex-wrap items-center gap-1.5">
						<span class="mr-1 text-[11px] font-medium text-slate-400">Quick fill:</span>
						{#each REMARK_SUGGESTIONS as suggestion (suggestion)}
							<button
								type="button"
								onclick={() => (draft.terms[selectedTerm].remark = suggestion)}
								class="rounded-lg border border-fuchsia-400/20 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-medium text-fuchsia-100 transition hover:border-fuchsia-400/50 hover:bg-fuchsia-500/20"
							>
								{suggestion}
							</button>
						{/each}
					</div>
				</div>

				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
					<!-- Result -->
					<div class="rounded-xl border border-white/10 bg-slate-950/35 p-3.5">
						<label
							for="term-result"
							class="block text-[11px] font-semibold tracking-wider text-slate-300 uppercase"
						>
							Result
						</label>
						<input
							id="term-result"
							type="text"
							data-testid="term-result-input"
							bind:value={draft.terms[selectedTerm].result}
							placeholder="e.g. PASS"
							maxlength="24"
							class="mt-2 w-full rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-sm font-semibold text-white outline-none placeholder:text-slate-500 focus:border-cyan-400/70"
						/>
						<div class="mt-2 flex flex-wrap gap-1.5">
							{#each RESULT_SUGGESTIONS as opt (opt)}
								<button
									type="button"
									onclick={() => (draft.terms[selectedTerm].result = opt)}
									class="rounded-md border px-2 py-0.5 text-[10px] font-bold transition {draft.terms[
										selectedTerm
									].result?.trim() === opt
										? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-100'
										: 'border-emerald-400/20 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20'}"
								>
									{opt}
								</button>
							{/each}
						</div>
					</div>

					<!-- Percentage (auto) -->
					<div class="rounded-xl border border-white/10 bg-slate-950/35 p-3.5">
						<p class="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
							Percentage
						</p>
						<p
							class="mt-2 rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-2 text-sm font-bold text-cyan-100"
							data-testid="term-percentage-preview"
						>
							{termMarksPreview.percentLabel ? `${termMarksPreview.percentLabel} %` : '—'}
						</p>
						<p class="mt-2 text-[10px] leading-snug text-slate-400">
							Auto: {termMarksPreview.sum}/{termMarksPreview.max} from entered marks
						</p>
					</div>

					<!-- Rank (auto-calculated per class & section) -->
					<div class="rounded-xl border border-white/10 bg-slate-950/35 p-3.5">
						<p class="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">Rank</p>
						<p
							class="mt-2 rounded-lg border border-cyan-400/25 bg-cyan-500/10 px-3 py-2 text-sm font-bold text-cyan-100"
							data-testid="term-rank-preview"
						>
							{ranks?.terms?.[selectedTerm] || '—'}
						</p>
						<p class="mt-2 text-[10px] text-slate-400">
							Auto rank in class &amp; section ({family === REPORT_FORMATS.KG.id
								? 'top 10: I–X'
								: 'top 5: I–V'}).
						</p>
					</div>

					<!-- Attendance (Annual term only) -->
					<div class="rounded-xl border border-white/10 bg-slate-950/35 p-3.5">
						<label
							for="term-attendance"
							class="block text-[11px] font-semibold tracking-wider text-slate-300 uppercase"
						>
							Attendance
						</label>
						<input
							id="term-attendance"
							type="text"
							data-testid="term-attendance-input"
							bind:value={draft.terms[selectedTerm].attendance}
							disabled={!isAnnualTerm(config, selectedTerm)}
							placeholder="e.g. 182/204"
							maxlength="20"
							class="mt-2 w-full rounded-lg border border-slate-700/80 bg-slate-900/80 px-3 py-2 text-sm font-semibold text-white outline-none placeholder:text-slate-500 focus:border-cyan-400/70 disabled:cursor-not-allowed disabled:opacity-40"
						/>
						<p class="mt-2 text-[10px] text-slate-400">
							{isAnnualTerm(config, selectedTerm)
								? 'Days present / total working days.'
								: 'Only entered for the Annual term.'}
						</p>
					</div>
				</div>
			</div>
		</section>

		<!-- Co-scholastic area -->
		<section
			class="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-xl shadow-black/20 backdrop-blur-xl"
		>
			<div
				class="border-b border-white/10 bg-linear-to-r from-fuchsia-500/10 via-violet-500/10 to-transparent p-5"
			>
				<div class="flex flex-wrap items-center gap-2">
					<h3 class="text-base font-bold tracking-wide text-white">CO-SCHOLASTIC AREA</h3>
					{#if family === REPORT_FORMATS.KG.id}
						<span
							class="rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-fuchsia-200"
						>
							{currentTermMeta?.name}
						</span>
					{:else}
						<span
							class="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200"
						>
							WHOLE YEAR SUMMARY
						</span>
					{/if}
				</div>
				<p class="mt-1 text-xs text-slate-400">
					{#if family === REPORT_FORMATS.KG.id}
						Select a grade for each area in this term. ML and AB are also available if the child
						could not be assessed.
					{:else}
						One overall summary for the whole academic year — not term-wise. Fill it once; it stays
						the same across every term and is saved once for this student.
					{/if}
				</p>
			</div>

			<div class="p-5">
				{#if family === REPORT_FORMATS.KG.id}
					<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
						{#each coSubjects as subject (subject.id)}
							<div
								class="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-800/35 px-3.5 py-3 transition hover:border-fuchsia-400/25"
							>
								<label for="co-{subject.id}" class="text-xs font-semibold text-slate-200">
									{subject.name}
								</label>
								<div class="w-24 shrink-0">
									<select
										id="co-{subject.id}"
										bind:value={draft.terms[selectedTerm].coScholastic[subject.id]}
										class={gradeSelectClass(draft.terms[selectedTerm].coScholastic[subject.id])}
									>
										{#each gradeOptions as opt (opt.value)}
											<option value={opt.value}>{opt.label}</option>
										{/each}
									</select>
								</div>
							</div>
						{/each}
					</div>
					{#if hiddenCoNames.length > 0}
						<p
							class="mt-4 rounded-xl border border-white/10 bg-slate-950/40 px-3.5 py-2.5 text-xs text-slate-400"
						>
							{hiddenCoNames.join(', ')}
							{hiddenCoNames.length === 1 ? 'is' : 'are'} graded in Half Yearly and Annual terms only,
							matching the report card.
						</p>
					{/if}
				{:else}
					<div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
						<div class="rounded-2xl border border-fuchsia-400/20 bg-slate-950/35 p-4">
							<h4 class="mb-3 text-xs font-bold tracking-wider text-fuchsia-200 uppercase">
								{COSCHOLASTIC.PROFILE.name}
							</h4>
							<div class="space-y-2.5">
								{#each COSCHOLASTIC.PROFILE.fields as label, index (index)}
									<div class="flex items-center justify-between gap-3">
										<label for="profile-{index}" class="text-xs font-medium text-slate-300">
											{label}
										</label>
										<div class="w-24 shrink-0">
											<select
												id="profile-{index}"
												bind:value={draft.coScholastic.PROFILE[index]}
												class={gradeSelectClass(draft.coScholastic.PROFILE[index])}
											>
												{#each gradeOptions as opt (opt.value)}
													<option value={opt.value}>{opt.label}</option>
												{/each}
											</select>
										</div>
									</div>
								{/each}
							</div>
						</div>

						<div class="rounded-2xl border border-cyan-400/20 bg-slate-950/35 p-4">
							<h4 class="mb-3 text-xs font-bold tracking-wider text-cyan-200 uppercase">
								{COSCHOLASTIC.ACTIVITY.name}
							</h4>
							<div class="space-y-2.5">
								{#each COSCHOLASTIC.ACTIVITY.fields as label, index (index)}
									<div class="flex items-center justify-between gap-3">
										<label for="activity-{index}" class="text-xs font-medium text-slate-300">
											{label}
										</label>
										<div class="w-24 shrink-0">
											<select
												id="activity-{index}"
												bind:value={draft.coScholastic.ACTIVITY[index]}
												class={gradeSelectClass(draft.coScholastic.ACTIVITY[index])}
											>
												{#each gradeOptions as opt (opt.value)}
													<option value={opt.value}>{opt.label}</option>
												{/each}
											</select>
										</div>
									</div>
								{/each}
							</div>
						</div>
					</div>
				{/if}
			</div>
		</section>

		<!-- Bottom actions -->
		<section class="rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur-xl sm:p-5">
			{#if cloudSaveError}
				<div
					role="alert"
					class="mb-4 rounded-xl border border-rose-400/45 bg-rose-500/10 px-4 py-3 text-xs text-rose-100"
				>
					<p class="font-semibold">
						Could not save to Firestore — your draft is still safe on this device
					</p>
					<p class="mt-1 break-words text-rose-200/90">{cloudSaveError}</p>
				</div>
			{/if}

			<div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
				<div class="flex flex-wrap items-center gap-2">
					{#if confirmClearTerm}
						<span class="text-xs font-medium text-rose-200">
							{#if family === REPORT_FORMATS.KG.id}
								Clear all entered data for {getTermLabel(selectedTerm)}?
							{:else}
								Clear marks for {getTermLabel(selectedTerm)} (whole-year co-scholastic is kept)?
							{/if}
						</span>
						<button
							type="button"
							onclick={clearSelectedTerm}
							class="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
						>
							Yes, clear term
						</button>
						<button
							type="button"
							onclick={() => (confirmClearTerm = false)}
							class={secondaryButton}
						>
							Cancel
						</button>
					{:else}
						<button
							type="button"
							onclick={() => (confirmClearTerm = true)}
							class="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition hover:border-rose-400/50 hover:bg-rose-500/20"
						>
							Clear {getTermLabel(selectedTerm)} data
						</button>
					{/if}

					{#if hasUnsavedChanges}
						{#if confirmDiscardLocal}
							<span class="text-xs font-medium text-amber-200">
								{cloudDocExists
									? 'Replace local draft with saved Firestore data?'
									: 'Discard local draft (not in Firestore yet)?'}
							</span>
							<button
								type="button"
								onclick={discardLocalChanges}
								class="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
							>
								Yes, discard local
							</button>
							<button
								type="button"
								onclick={() => (confirmDiscardLocal = false)}
								class={secondaryButton}
							>
								Cancel
							</button>
						{:else}
							<button
								type="button"
								onclick={() => (confirmDiscardLocal = true)}
								title="Discard local changes that are not saved in Firestore"
								class="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2 text-xs font-medium text-amber-200 transition hover:border-amber-400/50 hover:bg-amber-500/20"
							>
								Discard local changes
							</button>
						{/if}
					{/if}
				</div>

				<div class="flex flex-wrap items-center gap-2.5 sm:gap-3">
					{#if feedback}
						<p
							role="status"
							aria-live="polite"
							class="w-full text-xs font-medium text-emerald-300 lg:w-auto"
						>
							{feedback}
						</p>
					{/if}
					{#if hasExtraToSave}
						<button
							type="button"
							onclick={() => saveTermsToCloud(unsavedTermIds)}
							disabled={!$currentUser || cloudSaving || cloudLoading}
							title="Save all terms that have unsaved changes in one write"
							class="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-4 py-2.5 text-xs font-semibold text-indigo-100 transition hover:border-indigo-400/70 hover:bg-indigo-500/25 disabled:cursor-not-allowed disabled:opacity-50"
						>
							Save all unsaved ({unsavedTermIds.length})
						</button>
					{/if}
					<button
						type="button"
						onclick={() => saveTermsToCloud([selectedTerm])}
						disabled={!$currentUser || cloudSaving || cloudLoading || termWarnings.length > 0}
						title={!$currentUser
							? 'Sign in to save to Firestore'
							: termWarnings.length > 0
								? 'Fix marks/grace warnings in this term before saving'
								: family === REPORT_FORMATS.KG.id
									? `Save ${getTermLabel(selectedTerm)} marks and co-scholastic to Firestore (other terms untouched)`
									: `Save ${getTermLabel(selectedTerm)} marks and whole-year co-scholastic to Firestore (other terms untouched)`}
						class="inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500 disabled:cursor-not-allowed disabled:opacity-50"
					>
						<svg
							class="h-3.5 w-3.5"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
							<path d="M17 21v-8H7v8M7 3v5h8" />
						</svg>
						{cloudSaving
							? 'Saving to Firestore…'
							: `Save ${getTermLabel(selectedTerm)} to Firestore`}
					</button>
				</div>
			</div>
		</section>
	{:else}
		<section
			role="status"
			class="rounded-2xl border border-amber-400/30 bg-amber-500/10 px-6 py-12 text-center text-sm text-amber-100"
		>
			No result configuration was found for class <strong>{student?.class || '—'}</strong>.
		</section>
	{/if}
</div>

{#if showPayloadModal}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			aria-label="Close JSON preview"
			onclick={() => (showPayloadModal = false)}
			class="absolute inset-0 cursor-default bg-slate-950/80 backdrop-blur-sm"
		></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="payload-title"
			class="relative flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-2xl shadow-black/50"
		>
			<div class="flex items-center justify-between gap-4 border-b border-white/10 p-5">
				<div>
					<h2 id="payload-title" class="text-lg font-semibold text-white">Result JSON Preview</h2>
					<p class="mt-0.5 text-xs text-slate-400">
						Planned payload for a future Firestore document (collection
						<code class="text-fuchsia-200">results</code> not required yet). Stored locally in your browser
						in the meantime.
					</p>
				</div>
				<button
					type="button"
					onclick={() => (showPayloadModal = false)}
					aria-label="Close"
					class="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="M5 5l10 10M15 5 5 15" />
					</svg>
				</button>
			</div>

			{#if modalError}
				<div
					class="mx-5 mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
				>
					{modalError}
				</div>
			{/if}

			<div class="flex-1 overflow-auto bg-slate-950/70 p-5">
				<pre class="font-mono text-xs leading-relaxed text-emerald-100">{payloadJson}</pre>
			</div>

			<div class="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 p-5">
				<button type="button" onclick={downloadPayload} class={secondaryButton}>
					Download .json
				</button>
				<button type="button" onclick={copyPayload} class={secondaryButton}>
					{copied ? 'Copied!' : 'Copy JSON'}
				</button>
				<button
					type="button"
					onclick={() => (showPayloadModal = false)}
					class="inline-flex items-center justify-center rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-5 py-2 text-xs font-semibold text-white transition hover:from-indigo-500 hover:to-fuchsia-500"
				>
					Close
				</button>
			</div>
		</div>
	</div>
{/if}
