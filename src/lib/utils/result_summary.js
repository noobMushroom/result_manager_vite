import { COSCHOLASTIC, EXAM_TYPES, GRADE_SCALE, GRADES, SUBJECTS } from './exams.js';
import {
	createStudentDraft,
	formatMarksCell,
	formatMarksValue,
	getCoScholasticSubjectsForTerm,
	getExamsForTerm,
	getReportFamily,
	getScholasticSubjects,
	getSubjectMaxForTerm,
	getSubjectTermPreview,
	getTermsForClass,
	hasNumericValue,
	isAnnualTerm,
	isGradeExamApplicable
} from './result_config.js';

const EXAM_SHORT_LABELS = {
	WRITT: 'WRITT',
	HW: 'H.W',
	CN: 'C.N',
	UT1: 'UT-I',
	UT2: 'UT-II',
	ORAL: 'ORAL',
	HALFYREX: 'HALF YR',
	ANNEX: 'ANNUAL'
};

const TERM_SHORT_LABELS = {
	I_TERM: 'Term I',
	II_TERM: 'Term II',
	HALFYR: 'Half Yr',
	ANN: 'Annual'
};

const round1 = (n) => Math.round(n * 10) / 10;

export function getExamShortLabel(examId) {
	return EXAM_SHORT_LABELS[examId] ?? examId;
}

export function getExamFullName(examId) {
	return EXAM_TYPES.find((e) => e.id === examId)?.name ?? examId;
}

export function getTermShortLabel(termId) {
	return TERM_SHORT_LABELS[termId] ?? termId;
}

export function formatReportClassLabel(classKey, section) {
	const raw = String(classKey ?? '')
		.trim()
		.toUpperCase();
	const base = raw === 'UKG' ? 'U.K.G' : raw === 'LKG' ? 'L.K.G' : raw || '—';
	const sec = String(section ?? '').trim();
	return sec && sec !== 'None' ? `${base} '${sec}'` : base;
}

function formatScholasticSubjectName(subjectId, name, family) {
	if (family !== 'KG') {
		if (subjectId === 'DRAW') return 'DRAWING (G)';
		if (subjectId === 'PT') return 'P.T (G)';
	}
	return name;
}

function cleanTermText(value) {
	return typeof value === 'string' ? value.trim() : '';
}

function buildMarkCellView(cell, exam) {
	const examId = exam.id;
	const status = cell?.status ?? 'NORMAL';
	if (status === 'MEDICAL') {
		return {
			examId,
			text: 'ML',
			graceLabel: '',
			tone: 'medical',
			applicable: true,
			recorded: true,
			excludedMax: Number(exam.maxMarks) || 0
		};
	}
	if (status === 'ABSENT') {
		return {
			examId,
			text: 'AB',
			graceLabel: '',
			tone: 'absent',
			applicable: true,
			recorded: true,
			excludedMax: 0
		};
	}
	const hasMarks = hasNumericValue(cell?.marks);
	const hasGrace = hasNumericValue(cell?.grace) && Number(cell.grace) !== 0;
	return {
		examId,
		text: formatMarksValue(cell?.marks, cell?.grace),
		graceLabel: '',
		tone: hasMarks || hasGrace ? 'normal' : 'muted',
		applicable: true,
		recorded: hasMarks,
		excludedMax: 0
	};
}

function sumMarkCells(subjectCells, exams) {
	let sum = 0;
	let graceSum = 0;
	let count = 0;
	let effectiveMax = 0;
	for (const exam of exams) {
		const cell = subjectCells?.[exam.id];
		const status = cell?.status ?? 'NORMAL';
		if (status === 'MEDICAL') continue; // ML removes this exam's max from every denominator.
		effectiveMax += Number(exam.maxMarks) || 0;
		if (status !== 'NORMAL' || !cell) continue;
		if (hasNumericValue(cell.marks)) {
			sum += Number(cell.marks);
			if (hasNumericValue(cell.grace)) graceSum += Number(cell.grace);
			count += 1;
		}
	}
	return { sum: sum + graceSum, graceSum, count, effectiveMax };
}

// Pure view model for one term's scholastic area (+ KG term co-scholastic).
// Grace marks are added into totals; ML cells remove their max from all denominators;
// marks cells display grace inline as 28*(G7).
export function buildTermReportModel(config, termId, termDraft) {
	const family = getReportFamily(config);
	const exams = getExamsForTerm(config, termId).map((e) => ({
		...e,
		shortName: getExamShortLabel(e.id)
	}));
	const maxTotal = getSubjectMaxForTerm(exams);
	const subjects = getScholasticSubjects(config);

	let filledCount = 0;
	let totalCount = 0;
	let marksMaxSum = 0;
	let marksTotalSum = 0;
	let marksCountSum = 0;
	let marksGraceSum = 0;
	let marksSubjectsTotal = 0;

	const rows = subjects.map((subject) => {
		const rawCells = termDraft?.scholastic?.[subject.id] ?? {};
		const displayName = formatScholasticSubjectName(subject.id, subject.name, family);

		if (subject.type === 'GRADE') {
			const cells = exams.map((exam) => {
				if (!isGradeExamApplicable(subject.id, exam.id)) {
					return {
						examId: exam.id,
						text: '',
						graceLabel: '',
						tone: 'na',
						applicable: false,
						recorded: false
					};
				}
				const value = rawCells[exam.id];
				const text = typeof value === 'string' ? value.trim() : '';
				return {
					examId: exam.id,
					text,
					graceLabel: '',
					tone: text ? 'grade' : 'muted',
					applicable: true,
					recorded: Boolean(text)
				};
			});
			for (const c of cells) {
				if (!c.applicable) continue;
				totalCount += 1;
				if (c.recorded) filledCount += 1;
			}
			return {
				id: subject.id,
				name: subject.name,
				displayName,
				type: 'GRADE',
				cells,
				total: {
					label: '',
					suffix: '',
					tone: 'na',
					max: null,
					value: null,
					grace: 0,
					percent: null
				}
			};
		}

		const cells = exams.map((exam) => buildMarkCellView(rawCells[exam.id], exam));
		for (const c of cells) {
			totalCount += 1;
			if (c.recorded) filledCount += 1;
		}

		const preview = getSubjectTermPreview(rawCells, exams);
		const sumInfo = sumMarkCells(rawCells, exams);
		marksMaxSum += sumInfo.effectiveMax;
		marksTotalSum += sumInfo.sum;
		marksCountSum += sumInfo.count;
		marksGraceSum += sumInfo.graceSum;
		marksSubjectsTotal += 1;

		return {
			id: subject.id,
			name: subject.name,
			displayName,
			type: 'MARKS',
			cells,
			total: {
				label: sumInfo.count > 0 ? preview.label : '',
				suffix: preview.suffix,
				tone: preview.tone === 'normal' ? 'total' : preview.tone,
				max: sumInfo.effectiveMax,
				value: sumInfo.count > 0 ? sumInfo.sum : null,
				grace: sumInfo.graceSum,
				percent:
					sumInfo.count > 0 && sumInfo.effectiveMax > 0
						? (sumInfo.sum / sumInfo.effectiveMax) * 100
						: null
			}
		};
	});

	const examTotals = exams.map((exam) => {
		let sum = 0;
		let rawSum = 0;
		let count = 0;
		let effectiveMax = 0;
		for (const row of rows) {
			if (row.type !== 'MARKS') continue;
			const cell = termDraft?.scholastic?.[row.id]?.[exam.id];
			const status = cell?.status ?? 'NORMAL';
			if (status === 'MEDICAL') continue; // ML removes this exam's max for this subject.
			effectiveMax += Number(exam.maxMarks) || 0;
			if (status !== 'NORMAL' || !cell) continue;
			if (hasNumericValue(cell.marks)) {
				const marks = Number(cell.marks);
				sum += marks + (hasNumericValue(cell.grace) ? Number(cell.grace) : 0);
				rawSum += marks;
				count += 1;
			}
		}
		return {
			examId: exam.id,
			label: count > 0 ? String(sum) : '',
			rawLabel: count > 0 ? String(rawSum) : '',
			suffix: '',
			count,
			max: exam.maxMarks,
			effectiveMax
		};
	});

	const termCoSubjects = getCoScholasticSubjectsForTerm(config, termId);
	const coScholastic = termCoSubjects.map((s) => {
		const value = termDraft?.coScholastic?.[s.id];
		return {
			id: s.id,
			name: s.name,
			grade: typeof value === 'string' ? value : '',
			applicable: true
		};
	});
	const coTotalCount = termCoSubjects.length;
	const coFilledCount = coScholastic.filter((c) => Boolean(c.grade)).length;
	const percentage =
		marksCountSum > 0 && marksMaxSum > 0 ? (marksTotalSum / marksMaxSum) * 100 : null;

	return {
		termId,
		exams,
		maxTotal,
		rows,
		marksSubjectsTotal,
		termTotal: {
			examTotals,
			label: marksSubjectsTotal > 0 && marksCountSum > 0 ? String(marksTotalSum) : '',
			suffix: '',
			max: marksMaxSum,
			value: marksCountSum > 0 ? marksTotalSum : null,
			grace: marksGraceSum,
			percentage,
			percentageLabel: percentage !== null ? percentage.toFixed(2) : ''
		},
		summary: {
			result: cleanTermText(termDraft?.result),
			rank: cleanTermText(termDraft?.rank),
			attendance: isAnnualTerm(config, termId) ? cleanTermText(termDraft?.attendance) : '',
			remark: cleanTermText(termDraft?.remark)
		},
		remark: cleanTermText(termDraft?.remark),
		filledCount,
		totalCount,
		hasAny: filledCount > 0,
		isComplete: totalCount > 0 && filledCount === totalCount,
		coScholastic,
		coFilledCount,
		coTotalCount,
		coHasAny: coFilledCount > 0,
		coIsComplete: coTotalCount > 0 && coFilledCount === coTotalCount
	};
}

// Average letter grade from grade strings (ML/AB/blank ignored). Returns '' when none.
export function averageGradeLabel(grades) {
	const indices = (grades ?? [])
		.map((g) => GRADES.indexOf(String(g ?? '').trim()))
		.filter((i) => i !== -1);
	if (indices.length === 0) return '';
	const avg = indices.reduce((s, i) => s + i, 0) / indices.length;
	const idx = Math.max(0, Math.min(GRADES.length - 1, Math.round(avg)));
	return GRADES[idx];
}

// Cross-term grand totals for the all-terms marks table.
// ML cells reduce every denominator (per subject and overall); final percentage is always out of
// the full-year maximum (450 Nursery, 600 LKG, 1200 UKG, 1400/1600/1800 for classes 1-8),
// minus any ML exclusions.
export function buildGrandTotals(termEntries) {
	if (!termEntries?.length) {
		return {
			bySubject: {},
			marksSum: null,
			fullMax: 0,
			activeMax: 0,
			perSubjectMax: 0,
			percentageLabel: ''
		};
	}

	const bySubject = {};
	for (const firstRow of termEntries[0].model.rows) {
		if (firstRow.type === 'GRADE') {
			const grades = [];
			for (const entry of termEntries) {
				const row = entry.model.rows.find((r) => r.id === firstRow.id);
				for (const cell of row?.cells ?? []) {
					if (cell.applicable && cell.text) grades.push(cell.text);
				}
			}
			const grade = averageGradeLabel(grades);
			bySubject[firstRow.id] = {
				id: firstRow.id,
				type: 'GRADE',
				isGrade: true,
				grade,
				label: grade,
				suffix: '',
				value: null,
				grace: 0,
				max: null,
				percent: null
			};
			continue;
		}

		let value = 0;
		let grace = 0;
		let max = 0;
		let count = 0;
		for (const entry of termEntries) {
			const row = entry.model.rows.find((r) => r.id === firstRow.id);
			if (!row) continue;
			max += row.total.max ?? 0;
			if (row.total.value !== null && row.total.value !== undefined) {
				value += row.total.value;
				grace += row.total.grace ?? 0;
				count += 1;
			}
		}
		bySubject[firstRow.id] = {
			id: firstRow.id,
			type: 'MARKS',
			isGrade: false,
			grade: '',
			label: count > 0 ? String(value) : '',
			suffix: '',
			value: count > 0 ? value : null,
			grace,
			max,
			percent: count > 0 && max > 0 ? (value / max) * 100 : null
		};
	}

	let marksSum = 0;
	let fullMax = 0;
	let activeMax = 0;
	let perSubjectMax = 0;
	let anyMarks = false;
	for (const entry of termEntries) {
		const tt = entry.model.termTotal;
		const firstMarksRow = entry.model.rows.find((r) => r.type === 'MARKS');
		perSubjectMax += firstMarksRow?.total?.max ?? entry.model.maxTotal ?? 0;
		fullMax += tt.max ?? 0;
		if (tt.value !== null && tt.value !== undefined) {
			anyMarks = true;
			marksSum += tt.value;
			activeMax += tt.max ?? 0;
		}
	}
	return {
		bySubject,
		marksSum: anyMarks ? marksSum : null,
		fullMax,
		activeMax,
		perSubjectMax,
		percentageLabel: anyMarks && fullMax > 0 ? ((marksSum / fullMax) * 100).toFixed(2) : ''
	};
}

// Classes 1-8 whole-year co-scholastic groups (STUDENT PROFILE + ACHIEVEMENT IN ACTIVITY).
export function buildYearlyCoScholasticGroups(coScholastic) {
	return ['PROFILE', 'ACTIVITY'].map((key) => {
		const group = COSCHOLASTIC[key];
		const items = group.fields.map((label, i) => {
			const value = coScholastic?.[key]?.[i];
			return { label, grade: typeof value === 'string' ? value : '' };
		});
		const filled = items.filter((item) => Boolean(item.grade)).length;
		return {
			id: key,
			name: group.name,
			items,
			filled,
			total: items.length
		};
	});
}

// KG term-wise co-scholastic matrix across all terms (handles WS_ACT only in HALFYR/ANN).
export function buildKgCoScholasticMatrix(config, draft) {
	if (!config || getReportFamily(config) !== 'KG') return [];
	const terms = getTermsForClass(config);
	const coConfig = config.coScholastic ?? { terms: [], subjects: [], subjectTerms: {} };
	return (coConfig.subjects ?? []).map((subjectId) => {
		const allowedTerms = coConfig.subjectTerms?.[subjectId] ?? coConfig.terms ?? [];
		const cells = terms.map((t) => {
			const applicable = allowedTerms.includes(t.id);
			const raw = draft?.terms?.[t.id]?.coScholastic?.[subjectId];
			const grade = applicable && typeof raw === 'string' ? raw : '';
			return { termId: t.id, applicable, grade };
		});
		return {
			id: subjectId,
			name: SUBJECTS[subjectId]?.name ?? subjectId,
			cells,
			grandGrade: averageGradeLabel(cells.map((c) => c.grade)),
			filled: cells.filter((c) => Boolean(c.grade)).length,
			total: cells.filter((c) => c.applicable).length
		};
	});
}

export const TERM_PROGRESS_COLORS = ['#6366f1', '#0ea5e9', '#f59e0b', '#ec4899'];

const round2 = (n) => Math.round(n * 100) / 100;

const KG_MILESTONE_LABELS = {
	I_TERM: 'Term 1',
	II_TERM: 'Term 2',
	HALFYR: 'Half Yearly',
	ANN: 'Annual'
};

// Chronological assessment checkpoints for Classes I–VIII (overall marks %, never subject-wise).
const PRIMARY_MILESTONE_EXAMS = [
	{ examId: 'UT1', label: 'UT1', fullName: 'Unit Test I' },
	{ examId: 'HALFYREX', label: 'Half Yearly', fullName: 'Half Yearly Exam' },
	{ examId: 'UT2', label: 'UT2', fullName: 'Unit Test II' },
	{ examId: 'ANNEX', label: 'Annual', fullName: 'Annual Exam' }
];

function buildKgMilestones(entries) {
	return entries.map((entry, i) => {
		const tt = entry.model?.termTotal ?? {};
		const summary = entry.model?.summary ?? {};
		const hasMarks =
			tt.value !== null &&
			tt.value !== undefined &&
			tt.percentage !== null &&
			tt.percentage !== undefined;
		const label = KG_MILESTONE_LABELS[entry.id] ?? getTermShortLabel(entry.id);
		return {
			key: entry.id,
			kind: 'term',
			termId: entry.id,
			label,
			axisLabel: label,
			fullName: entry.name || label,
			color: TERM_PROGRESS_COLORS[i % TERM_PROGRESS_COLORS.length],
			value: hasMarks ? tt.value : null,
			max: tt.max ?? 0,
			perSubjectMax: null,
			marksLabel: hasMarks ? `${tt.value}/${tt.max}` : '—',
			percent: hasMarks ? round1(Number(tt.percentage)) : null,
			percentLabel: hasMarks ? tt.percentageLabel || Number(tt.percentage).toFixed(2) : '',
			result: summary.result || '',
			rank: summary.rank || '',
			hasMarks
		};
	});
}

function buildPrimaryMilestones(config, entries) {
	const marksSubjectCount = getScholasticSubjects(config).filter((s) => s.type === 'MARKS').length;
	return PRIMARY_MILESTONE_EXAMS.map((m, i) => {
		let perSubjectMax = 0;
		let max = 0;
		let sum = 0;
		let count = 0;
		for (const entry of entries) {
			const exam = (entry.model?.exams ?? []).find((ex) => ex.id === m.examId);
			if (!exam) continue;
			perSubjectMax = Number(exam.maxMarks) || 0;
			const et = (entry.model?.termTotal?.examTotals ?? []).find((e) => e.examId === m.examId);
			if (!et) continue;
			max += et.effectiveMax ?? perSubjectMax * marksSubjectCount;
			if (et.rawLabel !== '') {
				sum += Number(et.rawLabel);
				count += et.count ?? 0;
			}
		}
		const hasMarks = count > 0;
		const value = hasMarks ? sum : null;
		const percent = hasMarks && max > 0 ? (sum / max) * 100 : null;
		return {
			key: m.examId,
			kind: 'exam',
			termId: m.examId,
			examId: m.examId,
			label: m.label,
			axisLabel: m.label,
			fullName: m.fullName,
			color: TERM_PROGRESS_COLORS[i % TERM_PROGRESS_COLORS.length],
			value,
			max,
			perSubjectMax,
			marksLabel: hasMarks ? `${value}/${max}` : '—',
			percent: percent !== null ? round1(percent) : null,
			percentLabel: percent !== null ? percent.toFixed(2) : '',
			result: '',
			rank: '',
			hasMarks
		};
	});
}

// Single chart on Page 2: overall progress throughout the year as a pure line graph (no bars, no pie).
// Classes I–VIII plot UT1 → Half Yearly → UT2 → Annual; KG plots its terms (Term 1 → Half Yearly → Term 2 → Annual).
export function buildYearProgressReport(config, termEntries, width = 700, height = 330) {
	const entries = Array.isArray(termEntries) ? termEntries : [];
	const isKg = getReportFamily(config) === 'KG';
	const milestones = isKg ? buildKgMilestones(entries) : buildPrimaryMilestones(config, entries);

	const hasAnyMarks = milestones.some((m) => m.hasMarks);
	// Final/annual percentage is always out of the full-year maximum (minus ML exclusions),
	// matching the report card's grand total (e.g. 1800 for classes III-VIII, 600 for LKG).
	const overallValue = entries.reduce((s, e) => {
		const v = e.model?.termTotal?.value;
		return s + (v !== null && v !== undefined ? Number(v) : 0);
	}, 0);
	const overallMax = entries.reduce((s, e) => s + (Number(e.model?.termTotal?.max) || 0), 0);
	const overallPercent = hasAnyMarks && overallMax > 0 ? (overallValue / overallMax) * 100 : null;

	const padL = 50;
	const padR = 28;
	const padT = 38;
	const padB = 58;
	const plotLeft = padL;
	const plotRight = width - padR;
	const plotW = Math.max(1, plotRight - plotLeft);
	const baselineY = height - padB;
	const topY = padT;
	const plotH = Math.max(1, baselineY - topY);
	const n = milestones.length;
	const slotW = n > 0 ? plotW / n : plotW;

	const gridTicks = [0, 25, 50, 75, 100].map((pct) => ({
		pct,
		y: round1(baselineY - (pct / 100) * plotH),
		label: `${pct}%`
	}));

	const points = [];
	const chartMilestones = milestones.map((m, i) => {
		const cx = round1(padL + (i + 0.5) * slotW);
		const pct =
			m.percent !== null && Number.isFinite(Number(m.percent))
				? Math.max(0, Math.min(100, Number(m.percent)))
				: null;
		const py = pct !== null ? round1(baselineY - (pct / 100) * plotH) : null;
		const hasValue = py !== null;
		if (hasValue) points.push({ key: m.key, x: cx, y: py, color: m.color, percent: pct });
		const pillY = round1(Math.max(4, (py ?? baselineY) - 34));
		return {
			key: m.key,
			cx,
			y: py,
			hasValue,
			pill: {
				x: round1(cx - 37),
				y: pillY,
				width: 74,
				height: 22,
				textX: cx,
				textY: round1(pillY + 15)
			},
			labelText: hasValue ? `${m.percentLabel}%` : '',
			axisLabel: m.axisLabel,
			axisMarksLabel: m.marksLabel,
			axisY1: round1(baselineY + 23),
			axisY2: round1(baselineY + 41),
			color: m.color
		};
	});

	const linePath = points.length >= 2 ? `M ${points.map((p) => `${p.x} ${p.y}`).join(' L ')}` : '';
	const areaPath =
		points.length >= 2
			? `M ${points[0].x} ${round2(baselineY)} L ${points.map((p) => `${p.x} ${p.y}`).join(' L ')} L ${points[points.length - 1].x} ${round2(baselineY)} Z`
			: '';

	return {
		milestones,
		overall: {
			value: hasAnyMarks ? overallValue : null,
			max: overallMax,
			percent: overallPercent !== null ? round1(overallPercent) : null,
			percentLabel: overallPercent !== null ? `${overallPercent.toFixed(2)}%` : '—'
		},
		hasAnyMarks,
		chart: {
			width,
			height,
			plotLeft,
			plotRight,
			topY,
			baselineY,
			plotH,
			gridTicks,
			milestones: chartMilestones,
			points,
			linePath,
			areaPath,
			hasLine: points.length >= 2
		}
	};
}

export function formatGradeRange(g) {
	return g.min === 0 ? `${g.max} & below` : `${g.min}–${g.max}`;
}

export function getGradeScaleDisplay() {
	return GRADE_SCALE.map((g) => ({ range: formatGradeRange(g), grade: g.grade }));
}

// High-level summary used by badges and the compact card variant.
export function getResultOverview(config, draft) {
	if (!config) {
		return { terms: [], startedTerms: 0, totalTerms: 0, completedTerms: 0, yearlyCo: null };
	}
	const terms = getTermsForClass(config).map((t) => {
		const model = buildTermReportModel(config, t.id, draft?.terms?.[t.id]);
		return {
			id: t.id,
			name: t.name,
			shortName: getTermShortLabel(t.id),
			hint: t.hint,
			filledCount: model.filledCount,
			totalCount: model.totalCount,
			hasAny: model.hasAny,
			isComplete: model.isComplete,
			coFilledCount: model.coFilledCount,
			coTotalCount: model.coTotalCount,
			coHasAny: model.coHasAny,
			coIsComplete: model.coIsComplete
		};
	});
	const yearlyGroups =
		getReportFamily(config) === 'KG' ? null : buildYearlyCoScholasticGroups(draft?.coScholastic);
	const yearlyCo = yearlyGroups
		? {
				filled: yearlyGroups.reduce((s, g) => s + g.filled, 0),
				total: yearlyGroups.reduce((s, g) => s + g.total, 0),
				hasAny: yearlyGroups.some((g) => g.filled > 0)
			}
		: null;

	return {
		terms,
		startedTerms: terms.filter((t) => t.hasAny || t.coHasAny).length,
		totalTerms: terms.length,
		completedTerms: terms.filter((t) => t.isComplete).length,
		yearlyCo
	};
}

export { createStudentDraft, formatMarksCell };
