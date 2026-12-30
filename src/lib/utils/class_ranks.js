import { getReportFamily, getTermsForClass, mergeResultDraftSources } from './result_config.js';
import { buildGrandTotals, buildTermReportModel } from './result_summary.js';

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function toRomanRank(rank) {
	return ROMAN_NUMERALS[rank - 1] ?? '';
}

function indexResults(cloudResults = []) {
	const byId = new Map();
	for (const doc of cloudResults ?? []) {
		if (doc?.id) byId.set(String(doc.id), doc);
	}
	for (const doc of cloudResults ?? []) {
		const studentId = String(doc?.studentId ?? '').trim();
		if (studentId && !byId.has(studentId)) byId.set(studentId, doc);
	}
	return byId;
}

// Dense ranks within each class section, using ML-adjusted percentages.
// Equal scores share a rank; only the top 5 (classes I-VIII) or top 10 (KG) get I-V / I-X.
export function computeClassRanks({
	students = [],
	cloudResults = [],
	loadLocalDraft = null,
	config
}) {
	const ranks = new Map();
	if (!config) return ranks;

	const byId = indexResults(cloudResults);
	const termIds = getTermsForClass(config).map((t) => t.id);
	const cap = getReportFamily(config) === 'KG' ? 10 : 5;
	const sections = new Map();

	for (const student of students) {
		if (!student?.id) continue;
		const localStored = typeof loadLocalDraft === 'function' ? loadLocalDraft(student.id) : null;
		const cloudStored = byId.get(String(student.id)) ?? null;
		const { draft } = mergeResultDraftSources(student, config, localStored, cloudStored);
		const entries = termIds.map((termId) => ({
			id: termId,
			model: buildTermReportModel(config, termId, draft.terms?.[termId])
		}));
		const termScores = {};
		for (const entry of entries) {
			const pct = entry.model.termTotal.percentage;
			termScores[entry.id] = pct === null || pct === undefined ? null : Number(pct.toFixed(2));
		}
		const grand = buildGrandTotals(entries);
		const overall =
			grand.marksSum !== null && grand.fullMax > 0
				? Number(((grand.marksSum / grand.fullMax) * 100).toFixed(2))
				: null;
		const section = String(student.section ?? '').trim() || 'None';
		if (!sections.has(section)) sections.set(section, []);
		sections.get(section).push({
			id: String(student.id),
			termScores,
			overall
		});
	}

	for (const cohort of sections.values()) {
		const rankedBy = (scoreOf) => {
			const scored = cohort
				.map((item) => ({ id: item.id, value: scoreOf(item) }))
				.filter((item) => item.value !== null && item.value !== undefined);
			const distinct = [...new Set(scored.map((s) => s.value))].sort((a, b) => b - a);
			const romanByScore = new Map(
				distinct.slice(0, cap).map((value, i) => [value, toRomanRank(i + 1)])
			);
			return new Map(
				scored
					.filter((s) => romanByScore.has(s.value))
					.map((s) => [s.id, romanByScore.get(s.value)])
			);
		};

		const overallRanks = rankedBy((item) => item.overall);
		const termRanks = Object.fromEntries(
			termIds.map((termId) => [termId, rankedBy((item) => item.termScores[termId])])
		);
		for (const item of cohort) {
			const terms = {};
			for (const termId of termIds) terms[termId] = termRanks[termId].get(item.id) ?? '';
			ranks.set(item.id, { terms, overall: overallRanks.get(item.id) ?? '' });
		}
	}

	return ranks;
}
