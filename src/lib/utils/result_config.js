import { CLASS_RESULT_CONFIG } from './class_result_config.js';
import {
	COSCHOLASTIC,
	ENTRY_STATUS,
	EXAM_TYPES,
	GRADES,
	REPORT_FORMATS,
	SUBJECTS,
	TERMS
} from './exams.js';

const EXAM_COLUMN_ORDER = ['WRITT', 'HW', 'CN', 'UT1', 'UT2', 'ORAL', 'HALFYREX', 'ANNEX'];

const VALID_STATUSES = new Set(ENTRY_STATUS.map((s) => s.id));

export function getClassResultConfig(classKey) {
	const key = String(classKey ?? '')
		.trim()
		.toUpperCase();
	return CLASS_RESULT_CONFIG[key] ?? null;
}

export function getReportFamily(config) {
	return config?.scholastic ? REPORT_FORMATS.KG.id : REPORT_FORMATS.PRIMARY.id;
}

export function getTermsForClass(config) {
	if (!config) return [];
	const family = getReportFamily(config);
	const termIds = config.scholastic?.terms ?? config.terms ?? [];
	return termIds.map((id) => ({
		id,
		name: TERMS.find((t) => t.id === id)?.name ?? id,
		hint:
			family === REPORT_FORMATS.PRIMARY.id
				? id === 'I_TERM'
					? 'Half Yearly'
					: id === 'II_TERM'
						? 'Annual'
						: ''
				: ''
	}));
}

export function getTermLabel(termId) {
	return TERMS.find((t) => t.id === termId)?.name ?? termId;
}

// Attendance is recorded only once a year, on the Annual term (II_TERM for classes I-VIII, ANN for KG).
export function isAnnualTerm(config, termId) {
	return getReportFamily(config) === REPORT_FORMATS.KG.id ? termId === 'ANN' : termId === 'II_TERM';
}

export function getMaxMarksForTerm(maxMarks, termId) {
	if (typeof maxMarks === 'number') return maxMarks;
	if (maxMarks && typeof maxMarks === 'object') {
		const value = maxMarks[termId] ?? maxMarks.default ?? 0;
		return Number(value) || 0;
	}
	return 0;
}

export function getExamsForTerm(config, termId) {
	const examsMap = config?.scholastic?.exams ?? config?.exams ?? {};
	return Object.entries(examsMap)
		.filter(([, exam]) => Array.isArray(exam?.terms) && exam.terms.includes(termId))
		.sort(([a], [b]) => {
			const ia = EXAM_COLUMN_ORDER.indexOf(a);
			const ib = EXAM_COLUMN_ORDER.indexOf(b);
			const ra = ia === -1 ? EXAM_COLUMN_ORDER.length : ia;
			const rb = ib === -1 ? EXAM_COLUMN_ORDER.length : ib;
			return ra - rb || a.localeCompare(b);
		})
		.map(([id, exam]) => ({
			id,
			name: EXAM_TYPES.find((e) => e.id === id)?.name ?? id,
			maxMarks: getMaxMarksForTerm(exam.maxMarks, termId)
		}));
}

export function getScholasticSubjects(config) {
	const ids = config?.scholastic?.subjects ?? config?.subjects ?? [];
	return ids.map((id) => ({
		id,
		name: SUBJECTS[id]?.name ?? id,
		type: SUBJECTS[id]?.type === 'GRADE' ? 'GRADE' : 'MARKS'
	}));
}

export function getSubjectMaxForTerm(exams) {
	return exams.reduce((sum, exam) => sum + exam.maxMarks, 0);
}

// On report cards P.T is graded in the Half Yearly / Annual exam column only,
// while Drawing (G) appears in test/exam columns (never in Oral).
export function isGradeExamApplicable(subjectId, examId) {
	if (subjectId === 'PT') return examId === 'HALFYREX' || examId === 'ANNEX';
	return examId !== 'ORAL';
}

export function getCoScholasticSubjectsForTerm(config, termId) {
	if (getReportFamily(config) !== REPORT_FORMATS.KG.id) return [];
	const co = config.coScholastic ?? { terms: [], subjects: [] };
	return (co.subjects ?? [])
		.filter((id) => (co.subjectTerms?.[id] ?? co.terms ?? []).includes(termId))
		.map((id) => ({ id, name: SUBJECTS[id]?.name ?? id }));
}

export function getHiddenCoScholasticNamesForTerm(config, termId) {
	if (getReportFamily(config) !== REPORT_FORMATS.KG.id) return [];
	const co = config.coScholastic ?? { terms: [], subjects: [] };
	return (co.subjects ?? [])
		.filter((id) => !(co.subjectTerms?.[id] ?? co.terms ?? []).includes(termId))
		.map((id) => SUBJECTS[id]?.name ?? id);
}

export function getGradeOptions() {
	return [
		{ value: '', label: '—' },
		...GRADES.map((g) => ({ value: g, label: g })),
		{ value: 'ML', label: 'ML' },
		{ value: 'AB', label: 'AB' }
	];
}

export function getStatusShort(status) {
	return ENTRY_STATUS.find((s) => s.id === status)?.short ?? '';
}

export function hasNumericValue(value) {
	if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
		return false;
	}
	return !Number.isNaN(Number(value));
}

function sanitizeStatus(status) {
	return VALID_STATUSES.has(status) ? status : 'NORMAL';
}

function createMarksCell() {
	return { status: 'NORMAL', marks: '', grace: '' };
}

function mergeMarksCell(stored) {
	const cell = createMarksCell();
	if (stored && typeof stored === 'object') {
		cell.status = sanitizeStatus(stored.status);
		if (stored.marks !== null && stored.marks !== undefined) cell.marks = String(stored.marks);
		if (stored.grace !== null && stored.grace !== undefined) cell.grace = String(stored.grace);
	}
	return cell;
}

export function createTermDraft(config, termId) {
	const exams = getExamsForTerm(config, termId);
	const scholastic = {};

	for (const subject of getScholasticSubjects(config)) {
		const cells = {};
		for (const exam of exams) {
			cells[exam.id] = subject.type === 'GRADE' ? '' : createMarksCell();
		}
		scholastic[subject.id] = cells;
	}

	// Per-term result summary fields shown in each term's result column on the report card.
	const summary = { remark: '', result: '', rank: '', attendance: '' };

	// KG co-scholastic grades are term-wise; classes 1-8 co-scholastic is a single yearly summary.
	if (getReportFamily(config) === REPORT_FORMATS.KG.id) {
		const coScholastic = {};
		for (const subject of getCoScholasticSubjectsForTerm(config, termId)) {
			coScholastic[subject.id] = '';
		}
		return { scholastic, coScholastic, ...summary };
	}

	return { scholastic, ...summary };
}

export function mergeTermDraft(config, termId, stored) {
	const fresh = createTermDraft(config, termId);
	if (!stored || typeof stored !== 'object') return fresh;

	for (const [subjectId, cells] of Object.entries(fresh.scholastic)) {
		const storedCells = stored.scholastic?.[subjectId];
		if (!storedCells || typeof storedCells !== 'object') continue;
		for (const examId of Object.keys(cells)) {
			if (typeof cells[examId] === 'string') {
				cells[examId] =
					isGradeExamApplicable(subjectId, examId) && typeof storedCells[examId] === 'string'
						? storedCells[examId]
						: '';
			} else {
				cells[examId] = mergeMarksCell(storedCells[examId]);
			}
		}
	}

	if (fresh.coScholastic) {
		for (const subjectId of Object.keys(fresh.coScholastic)) {
			const value = stored.coScholastic?.[subjectId];
			fresh.coScholastic[subjectId] = typeof value === 'string' ? value : '';
		}
	}

	for (const key of ['remark', 'result', 'rank', 'attendance']) {
		if (key === 'attendance' && !isAnnualTerm(config, termId)) continue;
		if (typeof stored[key] === 'string') fresh[key] = stored[key];
	}

	return fresh;
}

function mergeYearlyCoScholasticDraft(storedCo, storedTerms) {
	const fresh = {
		PROFILE: COSCHOLASTIC.PROFILE.fields.map(() => ''),
		ACTIVITY: COSCHOLASTIC.ACTIVITY.fields.map(() => '')
	};

	// Migrate grades saved under an individual term in older local drafts, if any.
	let source = storedCo && typeof storedCo === 'object' ? storedCo : null;
	if (!source && storedTerms && typeof storedTerms === 'object') {
		for (const termDraft of Object.values(storedTerms)) {
			const candidate = termDraft?.coScholastic;
			if (
				Array.isArray(candidate?.PROFILE) &&
				(candidate.PROFILE.some((g) => g) || candidate.ACTIVITY?.some((g) => g))
			) {
				source = candidate;
				break;
			}
		}
	}
	if (!source) return fresh;

	for (const group of ['PROFILE', 'ACTIVITY']) {
		fresh[group] = fresh[group].map((_, i) => {
			const value = source[group]?.[i];
			return typeof value === 'string' ? value : '';
		});
	}
	return fresh;
}

// Accepts ISO strings, epoch ms, Date, or Firestore Timestamp objects.
export function toIsoTimestamp(value) {
	if (!value) return null;
	if (typeof value === 'string') return value;
	if (typeof value === 'number' && Number.isFinite(value)) return new Date(value).toISOString();
	if (value instanceof Date) {
		return Number.isNaN(value.getTime()) ? null : value.toISOString();
	}
	if (typeof value.toDate === 'function') {
		const d = value.toDate();
		if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
	}
	if (typeof value.seconds === 'number') {
		const ms = value.seconds * 1000 + Math.floor((value.nanoseconds ?? 0) / 1e6);
		return new Date(ms).toISOString();
	}
	return null;
}

// Older saves used `setDoc` with literal dot-separated keys (`"terms.I_TERM"`), which
// Firebase v13 stores as flat top-level field names instead of nested `terms.I_TERM` maps.
// Normalize those legacy documents so existing Firestore marks are still read correctly.
export function normalizeResultDocument(stored) {
	if (!stored || typeof stored !== 'object') return stored;
	const legacyEntries = Object.entries(stored).filter(
		([key, value]) =>
			key.startsWith('terms.') && key.length > 6 && value && typeof value === 'object'
	);
	if (legacyEntries.length === 0) return stored;
	const terms = { ...(stored.terms && typeof stored.terms === 'object' ? stored.terms : {}) };
	for (const [key, value] of legacyEntries) {
		const termId = key.slice(6);
		if (!(termId in terms)) terms[termId] = value;
	}
	return { ...stored, terms };
}

export function createStudentDraft(student, config, stored = null) {
	const source = normalizeResultDocument(stored);
	const terms = {};
	const termUpdatedAt = {};
	for (const term of getTermsForClass(config)) {
		terms[term.id] = mergeTermDraft(config, term.id, source?.terms?.[term.id]);
		termUpdatedAt[term.id] =
			source?.termUpdatedAt?.[term.id] ??
			toIsoTimestamp(source?.terms?.[term.id]?.updatedAt) ??
			(source?.terms?.[term.id] ? toIsoTimestamp(source?.updatedAt) : null) ??
			null;
	}
	const draft = {
		studentId: student?.id ?? null,
		class: student?.class ?? '',
		section: student?.section || 'None',
		updatedAt: toIsoTimestamp(source?.updatedAt),
		termUpdatedAt,
		coUpdatedAt:
			source?.coUpdatedAt ??
			toIsoTimestamp(source?.coScholasticUpdatedAt) ??
			(source?.coScholastic ? toIsoTimestamp(source?.updatedAt) : null) ??
			null,
		terms
	};
	if (config && getReportFamily(config) !== REPORT_FORMATS.KG.id) {
		draft.coScholastic = mergeYearlyCoScholasticDraft(source?.coScholastic, source?.terms);
	}
	return draft;
}

export function formatMarksValue(marks, grace) {
	if (!hasNumericValue(marks)) return '';
	const base = String(marks).trim();
	const hasGrace = hasNumericValue(grace) && Number(grace) !== 0;
	return hasGrace ? `${base}*(G${String(grace).trim()})` : base;
}

export function formatMarksCell(cell) {
	if (!cell || typeof cell !== 'object') return '';
	if (cell.status === 'MEDICAL') return 'ML';
	if (cell.status === 'ABSENT') return 'AB';
	return formatMarksValue(cell.marks, cell.grace);
}

// UI-only preview for the selected term; not stored in the draft payload.
export function getSubjectTermPreview(cells, exams) {
	const list = exams.map((exam) => cells?.[exam.id]).filter(Boolean);
	if (list.length === 0)
		return { label: '—', suffix: '', tone: 'muted', filled: 0, total: exams.length };

	const statuses = list.map((cell) => sanitizeStatus(cell.status));
	if (statuses.every((s) => s === 'MEDICAL')) {
		return { label: 'ML', suffix: '', tone: 'medical', filled: list.length, total: exams.length };
	}
	if (statuses.every((s) => s === 'ABSENT')) {
		return { label: 'AB', suffix: '', tone: 'absent', filled: list.length, total: exams.length };
	}

	let sum = 0;
	let graceSum = 0;
	let filled = 0;
	for (const cell of list) {
		if (sanitizeStatus(cell.status) !== 'NORMAL') continue;
		if (hasNumericValue(cell.marks)) {
			sum += Number(cell.marks);
			if (hasNumericValue(cell.grace)) graceSum += Number(cell.grace);
			filled += 1;
		}
	}

	return {
		label: filled > 0 ? String(sum + graceSum) : '—',
		suffix: '',
		tone: filled > 0 ? 'normal' : 'muted',
		filled,
		total: exams.length
	};
}

export function getTermWarnings(config, termDraft, termId) {
	const warnings = [];
	const exams = getExamsForTerm(config, termId);
	const subjects = getScholasticSubjects(config);

	for (const subject of subjects) {
		if (subject.type !== 'MARKS') continue;
		for (const exam of exams) {
			const cell = termDraft?.scholastic?.[subject.id]?.[exam.id];
			if (!cell || sanitizeStatus(cell.status) !== 'NORMAL') continue;

			if (hasNumericValue(cell.marks)) {
				const value = Number(cell.marks);
				if (!Number.isInteger(value) || value < 0) {
					warnings.push(
						`${subject.name} · ${exam.name}: marks must be a whole number ≥ 0 (got ${cell.marks}).`
					);
				} else if (value > exam.maxMarks) {
					warnings.push(
						`${subject.name} · ${exam.name}: marks ${value} exceed max ${exam.maxMarks}.`
					);
				}
			}

			if (hasNumericValue(cell.grace)) {
				const grace = Number(cell.grace);
				if (!Number.isInteger(grace) || grace < 0) {
					warnings.push(
						`${subject.name} · ${exam.name}: grace must be a whole number ≥ 0 (got ${cell.grace}).`
					);
				} else if (grace > exam.maxMarks) {
					warnings.push(
						`${subject.name} · ${exam.name}: grace ${grace} is larger than max ${exam.maxMarks}.`
					);
				}
			}
		}
	}

	return warnings;
}

function toNumberOrNull(value) {
	return hasNumericValue(value) ? Number(value) : null;
}

function isoMs(iso) {
	const t = iso ? Date.parse(iso) : NaN;
	return Number.isNaN(t) ? 0 : t;
}

function termPayloadHasContent(payload) {
	if (!payload) return false;
	for (const cells of Object.values(payload.scholastic ?? {})) {
		for (const cell of Object.values(cells ?? {})) {
			if (typeof cell === 'string') {
				if (cell) return true;
			} else if (cell && (cell.marks !== null || cell.status !== 'NORMAL' || cell.grace !== null)) {
				return true;
			}
		}
	}
	if (['remark', 'result', 'rank', 'attendance'].some((key) => payload[key])) return true;
	return Object.values(payload.coScholastic ?? {}).some(Boolean);
}

// Per-term merge of a browser draft and a Firestore document so unsaved local work in one
// term and newer saved work in another term are both preserved. Returns canonical drafts.
export function mergeResultDraftSources(student, config, localStored = null, cloudStored = null) {
	const localDraft = localStored ? createStudentDraft(student, config, localStored) : null;
	const cloudDraft = createStudentDraft(student, config, cloudStored ?? null);
	const merged = createStudentDraft(student, config, null);

	for (const term of getTermsForClass(config)) {
		const tId = term.id;
		if (!localDraft) {
			merged.terms[tId] = cloudDraft.terms[tId];
			merged.termUpdatedAt[tId] = cloudDraft.termUpdatedAt[tId];
			continue;
		}
		const lPayload = buildTermPayload(config, tId, localDraft.terms[tId]);
		const cPayload = buildTermPayload(config, tId, cloudDraft.terms[tId]);
		const lContent = JSON.stringify(lPayload);
		const cContent = JSON.stringify(cPayload);
		const lMs = isoMs(localDraft.termUpdatedAt?.[tId]);
		const cMs = isoMs(cloudDraft.termUpdatedAt?.[tId]);
		if (lContent === cContent) {
			merged.terms[tId] = localDraft.terms[tId];
			merged.termUpdatedAt[tId] = localDraft.termUpdatedAt?.[tId] ?? cloudDraft.termUpdatedAt[tId];
		} else if (cloudStored && termPayloadHasContent(cPayload) && !termPayloadHasContent(lPayload)) {
			// An empty local draft must never hide marks already saved to Firestore (e.g. on
			// another device with a slightly different clock).
			merged.terms[tId] = cloudDraft.terms[tId];
			merged.termUpdatedAt[tId] = cloudDraft.termUpdatedAt[tId];
		} else if (!cloudStored || lMs >= cMs) {
			merged.terms[tId] = localDraft.terms[tId];
			merged.termUpdatedAt[tId] = localDraft.termUpdatedAt?.[tId] ?? null;
		} else {
			merged.terms[tId] = cloudDraft.terms[tId];
			merged.termUpdatedAt[tId] = cloudDraft.termUpdatedAt[tId];
		}
	}

	if (getReportFamily(config) !== REPORT_FORMATS.KG.id) {
		const lCo = localDraft?.coScholastic;
		const cCo = cloudDraft.coScholastic;
		const lMs = isoMs(localDraft?.coUpdatedAt);
		const cMs = isoMs(cloudDraft.coUpdatedAt);
		const sameCo = Boolean(lCo) && JSON.stringify(lCo) === JSON.stringify(cCo);
		const coHasContent = (value) =>
			Boolean(value && [value.PROFILE, value.ACTIVITY].some((g) => (g ?? []).some(Boolean)));
		if (
			!localDraft ||
			(cloudStored && coHasContent(cCo) && !coHasContent(lCo)) ||
			(cloudStored && !sameCo && cMs > lMs)
		) {
			merged.coScholastic = cCo;
			merged.coUpdatedAt = cloudDraft.coUpdatedAt;
		} else {
			merged.coScholastic = lCo;
			merged.coUpdatedAt = localDraft?.coUpdatedAt ?? cloudDraft.coUpdatedAt;
		}
	}

	const allTs = Object.values(merged.termUpdatedAt).filter(Boolean);
	if (merged.coUpdatedAt) allTs.push(merged.coUpdatedAt);
	merged.updatedAt =
		allTs.length > 0
			? allTs.sort().at(-1)
			: toIsoTimestamp(cloudStored?.updatedAt ?? localStored?.updatedAt);

	return { draft: merged, cloudDraft };
}

// Canonical JSON-safe payload for one term ({ scholastic, coScholastic? }).
// Used for partial Firestore writes (`terms.<termId>`) and dirty checks.
export function buildTermPayload(config, termId, termDraft) {
	const source = termDraft ?? createTermDraft(config, termId);
	const exams = getExamsForTerm(config, termId);
	const scholastic = {};

	for (const subject of getScholasticSubjects(config)) {
		const cells = {};
		for (const exam of exams) {
			const cell = source.scholastic?.[subject.id]?.[exam.id];
			if (subject.type === 'GRADE') {
				cells[exam.id] =
					isGradeExamApplicable(subject.id, exam.id) && typeof cell === 'string' && cell
						? cell
						: null;
			} else {
				const status = sanitizeStatus(cell?.status);
				cells[exam.id] = {
					status,
					marks: status === 'NORMAL' ? toNumberOrNull(cell?.marks) : null,
					grace: status === 'NORMAL' && hasNumericValue(cell?.grace) ? Number(cell.grace) : null
				};
			}
		}
		scholastic[subject.id] = cells;
	}

	const cleanText = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
	const payload = {
		scholastic,
		remark: cleanText(source.remark),
		result: cleanText(source.result),
		rank: cleanText(source.rank),
		attendance: isAnnualTerm(config, termId) ? cleanText(source.attendance) : null
	};

	if (getReportFamily(config) === REPORT_FORMATS.KG.id) {
		const coScholastic = {};
		for (const subject of getCoScholasticSubjectsForTerm(config, termId)) {
			const value = source.coScholastic?.[subject.id];
			coScholastic[subject.id] = typeof value === 'string' && value ? value : null;
		}
		payload.coScholastic = coScholastic;
	}

	return payload;
}

// Classes 1-8 yearly co-scholastic summary (null for KG, which is term-wise).
export function buildCoScholasticPayload(draft, config) {
	if (getReportFamily(config) === REPORT_FORMATS.KG.id) return null;
	const coScholastic = {};
	for (const group of ['PROFILE', 'ACTIVITY']) {
		coScholastic[group] = COSCHOLASTIC[group].fields.map((_, i) => {
			const value = draft?.coScholastic?.[group]?.[i];
			return typeof value === 'string' && value ? value : null;
		});
	}
	return coScholastic;
}

// Produces a clean JSON-safe full-year preview for export/inspection.
export function buildResultPayload(student, draft, config) {
	const terms = {};
	for (const term of getTermsForClass(config)) {
		terms[term.id] = buildTermPayload(config, term.id, draft.terms?.[term.id]);
	}

	const payload = {
		studentId: student.id,
		studentName: student.name ?? '',
		admissionNo: student.admissionNo ?? null,
		class: student.class,
		section: student.section || 'None',
		reportFamily: getReportFamily(config),
		draftUpdatedAt: draft.updatedAt ?? null,
		terms
	};

	// Classes 1-8 co-scholastic is one whole-year summary, stored once outside `terms`.
	const coScholastic = buildCoScholasticPayload(draft, config);
	if (coScholastic) payload.coScholastic = coScholastic;

	return payload;
}
