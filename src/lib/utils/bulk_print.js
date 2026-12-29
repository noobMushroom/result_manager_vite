import { CLASS_KEYS, sortClassKeys, sortStudents } from './grade.js';
import { CLASS_RESULT_CONFIG } from './class_result_config.js';
import { getClassResultConfig, mergeResultDraftSources } from './result_config.js';
import { getResultOverview } from './result_summary.js';

const NAMED_CLASS_LABELS = {
	NURSERY: 'Nursery',
	LKG: 'LKG',
	UKG: 'UKG'
};

export function formatBulkClassLabel(classKey) {
	const key = String(classKey ?? '')
		.trim()
		.toUpperCase();
	if (!key) return 'Class';
	return NAMED_CLASS_LABELS[key] ?? `Class ${key}`;
}

// Admin sees every printable class; teachers only see their assigned classes.
export function getAllowedBulkClasses({ isAdmin = false, assignedClasses = [] } = {}) {
	const source = isAdmin
		? CLASS_KEYS
		: (Array.isArray(assignedClasses) ? assignedClasses : [assignedClasses]).map((value) =>
				String(value ?? '')
					.trim()
					.toUpperCase()
			);
	const printable = source.filter(
		(key) =>
			Object.prototype.hasOwnProperty.call(CLASS_RESULT_CONFIG, key) &&
			Boolean(getClassResultConfig(key))
	);
	return sortClassKeys(printable);
}

export function pickInitialBulkClass(allowedClasses, requestedClass = '') {
	const allowed = Array.isArray(allowedClasses) ? allowedClasses : [];
	const requested = String(requestedClass ?? '')
		.trim()
		.toUpperCase();
	if (requested && allowed.includes(requested)) return requested;
	return allowed[0] ?? '';
}

export function indexResultsByStudentId(cloudResults = []) {
	const byId = new Map();
	for (const doc of cloudResults ?? []) {
		if (!doc) continue;
		if (doc.id) byId.set(String(doc.id), doc);
	}
	// Fallback index by studentId field without overriding primary document IDs.
	for (const doc of cloudResults ?? []) {
		if (!doc) continue;
		const studentId = String(doc.studentId ?? '').trim();
		if (studentId && !byId.has(studentId)) byId.set(studentId, doc);
	}
	return byId;
}

// Builds sorted, merged (cloud + local draft) entries with readiness metadata for one class.
export function buildBulkEntries({
	classKey,
	students = [],
	cloudResults = [],
	loadLocalDraft = null
} = {}) {
	const targetClass = String(classKey ?? '')
		.trim()
		.toUpperCase();
	const cloudByStudent = indexResultsByStudentId(cloudResults);
	const scoped = (students ?? []).filter(
		(stu) =>
			stu &&
			stu.id &&
			String(stu.class ?? '')
				.trim()
				.toUpperCase() === targetClass
	);

	return sortStudents(scoped).map((student) => {
		const config = getClassResultConfig(student.class);
		const localStored = typeof loadLocalDraft === 'function' ? loadLocalDraft(student.id) : null;
		const cloudStored = cloudByStudent.get(String(student.id)) ?? null;
		const { draft } = mergeResultDraftSources(student, config, localStored, cloudStored);
		const overview = getResultOverview(config, draft);
		const readiness =
			overview.startedTerms === 0
				? 'empty'
				: overview.totalTerms > 0 && overview.completedTerms === overview.totalTerms
					? 'ready'
					: 'partial';

		const badge = getBulkReadinessBadge({ overview, readiness });
		return {
			student,
			config,
			draft,
			overview,
			readiness,
			badgeLabel: badge.label,
			badgeDetail: badge.detail,
			hasLocalDraft: Boolean(localStored),
			hasCloudDoc: Boolean(cloudStored)
		};
	});
}

export function filterBulkEntries(entries, query = '') {
	const q = String(query ?? '')
		.trim()
		.toLowerCase();
	if (!q) return [...(entries ?? [])];
	return (entries ?? []).filter(({ student }) => {
		const haystack = [student?.name, student?.admissionNo, student?.section, student?.rollNo]
			.map((value) =>
				String(value ?? '')
					.trim()
					.toLowerCase()
			)
			.filter(Boolean);
		return haystack.some((value) => value.includes(q));
	});
}

export function getBulkReadinessBadge(entry) {
	const overview = entry?.overview ?? {
		terms: [],
		startedTerms: 0,
		totalTerms: 0,
		completedTerms: 0,
		yearlyCo: null
	};
	const detailLines = (overview.terms ?? []).map(
		(t) =>
			`${t.shortName || t.name}: ${t.filledCount}/${t.totalCount} marks` +
			(t.coTotalCount > 0 ? `, ${t.coFilledCount}/${t.coTotalCount} co-scholastic` : '')
	);
	if (overview.yearlyCo) {
		detailLines.push(
			`Co-scholastic (year): ${overview.yearlyCo.filled}/${overview.yearlyCo.total}`
		);
	}

	const label =
		entry?.readiness === 'empty'
			? 'No marks yet'
			: entry?.readiness === 'ready'
				? `Ready ${overview.completedTerms}/${overview.totalTerms}`
				: `${overview.completedTerms}/${overview.totalTerms} terms`;

	return { label, detail: detailLines.join('\n') };
}

// Clean document.title for Save-as-PDF filename / headers (never contains "Result Manager").
export function buildBulkDocumentTitle(classKey, selectedCount, totalCount) {
	const label = formatBulkClassLabel(classKey);
	if (!totalCount || selectedCount === totalCount) return `${label} Results`;
	return `${label} Results (${selectedCount} of ${totalCount})`;
}
