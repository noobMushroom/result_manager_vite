import { describe, expect, it } from 'vitest';
import {
	buildTermPayload,
	createStudentDraft,
	createTermDraft,
	getClassResultConfig,
	getTermsForClass,
	mergeResultDraftSources,
	mergeTermDraft
} from './result_config.js';
import {
	averageGradeLabel,
	buildGrandTotals,
	buildKgCoScholasticMatrix,
	buildYearProgressReport,
	buildTermReportModel
} from './result_summary.js';

function fillKgTerm(config, termId, scores, coGrades = {}, summary = {}) {
	const term = createTermDraft(config, termId);
	const subjects = Object.keys(term.scholastic);
	const examIds = ['WRITT', 'HW', 'CN'];
	subjects.forEach((subId, sIdx) => {
		examIds.forEach((exId, eIdx) => {
			term.scholastic[subId][exId] = { status: 'NORMAL', marks: scores[sIdx][eIdx], grace: '' };
		});
	});
	Object.assign(term.coScholastic, coGrades);
	Object.assign(term, summary);
	return term;
}

function entriesFrom(config, termsMap) {
	return Object.entries(termsMap).map(([id, termDraft]) => ({
		id,
		name: id,
		model: buildTermReportModel(config, id, termDraft)
	}));
}

describe('per-term summary & result model', () => {
	it('computes term percentage and carries per-term result/rank/remark, with annual-only attendance', () => {
		const config = getClassResultConfig('NURSERY');
		const term = fillKgTerm(
			config,
			'HALFYR',
			[
				[28, 8, 8],
				[28, 9, 8],
				[30, 8, 8]
			],
			{},
			{
				remark: '  Excellent, keep it up  ',
				result: ' PASS ',
				rank: ' IV ',
				attendance: ' 182/204 '
			}
		);
		const model = buildTermReportModel(config, 'HALFYR', term);
		expect(model.termTotal.value).toBe(135);
		expect(model.termTotal.max).toBe(150);
		expect(model.termTotal.percentageLabel).toBe('90.00');
		expect(model.summary).toEqual({
			result: 'PASS',
			rank: 'IV',
			attendance: '', // HALFYR is not the Annual term
			remark: 'Excellent, keep it up'
		});
	});

	it('adds inline grace marks (28*(G7)) into subject, exam, term and grand totals without total suffixes', () => {
		const config = getClassResultConfig('NURSERY');
		const term = fillKgTerm(config, 'HALFYR', [
			[28, 8, 8],
			[28, 9, 8],
			[30, 8, 8]
		]);
		term.scholastic.ENG.WRITT.grace = 7;

		const model = buildTermReportModel(config, 'HALFYR', term);
		const eng = model.rows.find((r) => r.id === 'ENG');
		expect(eng.cells.find((c) => c.examId === 'WRITT')).toMatchObject({
			text: '28*(G7)',
			graceLabel: ''
		});
		expect(eng.total).toMatchObject({ label: '51', value: 51, suffix: '' });
		expect(model.termTotal.examTotals.find((e) => e.examId === 'WRITT')).toMatchObject({
			label: '93',
			rawLabel: '86',
			suffix: ''
		});
		expect(model.termTotal).toMatchObject({ label: '142', value: 142, suffix: '' });

		const gt = buildGrandTotals(entriesFrom(config, { HALFYR: term }));
		expect(gt.bySubject.ENG).toMatchObject({ label: '51', value: 51, suffix: '' });
		expect(gt.marksSum).toBe(142);
	});

	it('builds Firestore payload summary strings (or null when cleared) and merges them back', () => {
		const config = getClassResultConfig('LKG');
		const draft = createTermDraft(config, 'ANN');
		expect(draft.remark).toBe('');
		expect(draft.result).toBe('');
		expect(draft.rank).toBe('');
		expect(draft.attendance).toBe('');

		draft.remark = '  Good, can do better ';
		draft.result = 'PASS';
		draft.rank = 'III';
		draft.attendance = '171/204';
		const payload = buildTermPayload(config, 'ANN', draft);
		expect(payload.remark).toBe('Good, can do better');
		expect(payload.result).toBe('PASS');
		expect(payload.rank).toBe('III');
		expect(payload.attendance).toBe('171/204');

		draft.remark = '   ';
		const cleared = buildTermPayload(config, 'ANN', draft);
		expect(cleared.remark).toBeNull();
		expect(cleared.result).toBe('PASS');

		const merged = mergeTermDraft(config, 'ANN', payload);
		expect(merged.remark).toBe('Good, can do better');
		expect(merged.attendance).toBe('171/204');

		const nonAnnual = buildTermPayload(config, 'I_TERM', {
			...draft,
			attendance: '171/204'
		});
		expect(nonAnnual.attendance).toBeNull();
	});

	it('treats remark-only edits as unsaved term differences when merging drafts', () => {
		const config = getClassResultConfig('NURSERY');
		const student = { id: 's1', name: 'Test', class: 'NURSERY' };
		const cloud = createStudentDraft(student, config, null);
		const local = createStudentDraft(student, config, null);
		local.terms.HALFYR.remark = 'Very good, keep it up';
		local.termUpdatedAt.HALFYR = '2026-12-01T10:00:00.000Z';
		const { draft } = mergeResultDraftSources(student, config, local, cloud);
		expect(draft.terms.HALFYR.remark).toBe('Very good, keep it up');
	});

	it('reads legacy Firestore documents with literal "terms.<id>" field names', () => {
		const config = getClassResultConfig('NURSERY');
		const student = { id: 's1', name: 'Test', class: 'NURSERY' };
		const filled = fillKgTerm(config, 'HALFYR', [
			[28, 8, 8],
			[28, 9, 8],
			[30, 8, 8]
		]);
		const legacyCloud = {
			studentId: 's1',
			class: 'NURSERY',
			'terms.HALFYR': {
				...buildTermPayload(config, 'HALFYR', filled),
				updatedAt: '2026-12-01T10:00:00.000Z'
			}
		};
		const { draft, cloudDraft } = mergeResultDraftSources(student, config, null, legacyCloud);
		expect(cloudDraft.terms.HALFYR.scholastic.ENG.WRITT.marks).toBe('28');
		expect(draft.terms.HALFYR.scholastic.ENG.WRITT.marks).toBe('28');
	});

	it('never lets an empty local draft hide marks saved to Firestore on another device', () => {
		const config = getClassResultConfig('NURSERY');
		const student = { id: 's1', name: 'Test', class: 'NURSERY' };
		const cloudTerm = fillKgTerm(config, 'HALFYR', [
			[28, 8, 8],
			[28, 9, 8],
			[30, 8, 8]
		]);
		const cloud = createStudentDraft(student, config, null);
		cloud.terms.HALFYR = cloudTerm;
		cloud.termUpdatedAt.HALFYR = '2026-12-01T10:00:00.000Z';

		const local = createStudentDraft(student, config, null);
		// Empty local draft with a newer device clock must not mask saved cloud marks.
		local.termUpdatedAt.HALFYR = '2026-12-01T11:00:00.000Z';

		const { draft } = mergeResultDraftSources(student, config, local, cloud);
		expect(draft.terms.HALFYR.scholastic.ENG.WRITT.marks).toBe('28');
	});
});

describe('cross-term grand totals (per subject & overall)', () => {
	it('Nursery: per subject out of 150, overall /450 (Aanya reference card)', () => {
		const config = getClassResultConfig('NURSERY');
		const entries = entriesFrom(config, {
			HALFYR: fillKgTerm(config, 'HALFYR', [
				[28, 8, 8],
				[28, 9, 8],
				[30, 8, 8]
			]),
			II_TERM: fillKgTerm(config, 'II_TERM', [
				[29, 9, 9],
				[29, 9, 9],
				[30, 9, 9]
			]),
			ANN: fillKgTerm(config, 'ANN', [
				[30, 9, 8],
				[29, 9, 8],
				[27, 9, 8]
			])
		});
		const gt = buildGrandTotals(entries);
		expect(gt.perSubjectMax).toBe(150);
		expect(gt.fullMax).toBe(450);
		expect(gt.activeMax).toBe(450);
		expect(gt.marksSum).toBe(414);
		expect(gt.bySubject.ENG.value).toBe(138);
		expect(gt.bySubject.HIN.value).toBe(138);
		expect(gt.bySubject.MATHS.value).toBe(138);
	});

	it('Nursery partial year: overall denominator uses entered terms max', () => {
		const config = getClassResultConfig('NURSERY');
		const entries = entriesFrom(config, {
			HALFYR: fillKgTerm(config, 'HALFYR', [
				[28, 8, 8],
				[28, 9, 8],
				[30, 8, 8]
			]),
			II_TERM: createTermDraft(config, 'II_TERM'),
			ANN: createTermDraft(config, 'ANN')
		});
		const gt = buildGrandTotals(entries);
		expect(gt.perSubjectMax).toBe(150);
		expect(gt.fullMax).toBe(450);
		expect(gt.activeMax).toBe(150);
		expect(gt.marksSum).toBe(135);
	});

	it('LKG: per subject out of 200 across 4 terms (Aariz reference card)', () => {
		const config = getClassResultConfig('LKG');
		const entries = entriesFrom(config, {
			I_TERM: fillKgTerm(config, 'I_TERM', [
				[16, 7, 6],
				[19, 7, 7],
				[19, 7, 6]
			]),
			HALFYR: fillKgTerm(config, 'HALFYR', [
				[14, 8, 7],
				[23, 7, 7],
				[20, 6, 6]
			]),
			II_TERM: fillKgTerm(config, 'II_TERM', [
				[13, 7, 6],
				[19, 6, 6],
				[25, 7, 6]
			]),
			ANN: fillKgTerm(config, 'ANN', [
				[18, 8, 8],
				[24, 8, 7],
				[19, 7, 7]
			])
		});
		const gt = buildGrandTotals(entries);
		expect(gt.perSubjectMax).toBe(200);
		expect(gt.fullMax).toBe(600);
		expect(gt.bySubject.ENG.value).toBe(118);
		expect(gt.bySubject.HIN.value).toBe(140);
		expect(gt.bySubject.MATHS.value).toBe(135);
		expect(gt.marksSum).toBe(393);
	});

	it('UKG: per subject out of 300 (70+70+70+90) across 4 terms, overall /1200', () => {
		const config = getClassResultConfig('UKG');
		const entries = entriesFrom(config, {
			I_TERM: fillKgTerm(config, 'I_TERM', [
				[19, 6, 5],
				[24, 6, 5],
				[29, 6, 7],
				[28, 6, 6]
			]),
			HALFYR: fillKgTerm(config, 'HALFYR', [
				[24, 7, 7],
				[20, 7, 8],
				[32, 7, 6],
				[31, 8, 7]
			]),
			II_TERM: fillKgTerm(config, 'II_TERM', [
				[28, 7, 7],
				[20, 8, 7],
				[35, 8, 8],
				[23, 7, 8]
			]),
			ANN: createTermDraft(config, 'ANN')
		});
		const gt = buildGrandTotals(entries);
		expect(gt.perSubjectMax).toBe(300);
		expect(gt.fullMax).toBe(1200);
		// Only first 3 terms entered: 280 + 280 + 280 = 840 max -> marks 147+164+166 = 477
		expect(gt.activeMax).toBe(840);
		expect(gt.marksSum).toBe(477);
		expect(gt.bySubject.ENG.value).toBe(30 + 38 + 42);
	});

	it('Classes I-VIII: per subject out of 200, DRAW/PT are overall grades not marks', () => {
		const config = getClassResultConfig('I');
		const t1 = createTermDraft(config, 'I_TERM');
		const t2 = createTermDraft(config, 'II_TERM');
		for (const subId of Object.keys(t1.scholastic)) {
			if (subId === 'DRAW' || subId === 'PT') {
				t1.scholastic[subId] = { UT1: 'B+', ORAL: 'B+', HALFYREX: 'A' };
				t2.scholastic[subId] = { UT2: 'B', ORAL: 'B', ANNEX: 'B' };
			} else {
				const mc = (m) => ({ status: 'NORMAL', marks: m, grace: '' });
				t1.scholastic[subId] = { UT1: mc(15), ORAL: mc(15), HALFYREX: mc(45) };
				t2.scholastic[subId] = { UT2: mc(16), ORAL: mc(16), ANNEX: mc(48) };
			}
		}
		const entries = entriesFrom(config, { I_TERM: t1, II_TERM: t2 });
		const gt = buildGrandTotals(entries);
		expect(gt.perSubjectMax).toBe(200);
		expect(gt.fullMax).toBe(1400);
		expect(gt.bySubject.ENG_LIT.value).toBe(155);
		expect(gt.bySubject.DRAW.isGrade).toBe(true);
		expect(gt.bySubject.DRAW.grade).toBe('B+');
		// PT is graded only in HALFYREX (A) and ANNEX (B): midpoint is B+
		expect(gt.bySubject.PT.grade).toBe('B+');
	});

	it('class VI: ML in UT2 reduces subject total to 70/70, grand per-subject to 170 and final total to 1770', () => {
		const config = getClassResultConfig('VI');
		const t1 = createTermDraft(config, 'I_TERM');
		const t2 = createTermDraft(config, 'II_TERM');
		const marksSubjects = Object.keys(t1.scholastic).filter(
			(sub) => sub !== 'DRAW' && sub !== 'PT'
		);
		for (const sub of marksSubjects) {
			t1.scholastic[sub].UT1 = { status: 'NORMAL', marks: 28, grace: '' };
			t1.scholastic[sub].HALFYREX = { status: 'NORMAL', marks: 65, grace: '' };
			t2.scholastic[sub].UT2 = { status: 'NORMAL', marks: 26, grace: '' };
			t2.scholastic[sub].ANNEX = { status: 'NORMAL', marks: 65, grace: '' };
		}
		t2.scholastic.MATHS.UT2 = { status: 'MEDICAL', marks: null, grace: '' };

		const entries = entriesFrom(config, { I_TERM: t1, II_TERM: t2 });
		const t2Model = entries[1].model;
		const maths = t2Model.rows.find((r) => r.id === 'MATHS');
		expect(maths.total.max).toBe(70);
		expect(maths.cells.find((c) => c.examId === 'UT2').text).toBe('ML');
		expect(t2Model.termTotal.max).toBe(870); // 8 * 100 + 70
		expect(t2Model.termTotal.examTotals.find((e) => e.examId === 'UT2').effectiveMax).toBe(240);

		const gt = buildGrandTotals(entries);
		expect(gt.fullMax).toBe(1770); // 1800 - 30
		expect(gt.bySubject.MATHS.max).toBe(170); // 100 + 70
		expect(gt.marksSum).toBe(9 * (28 + 65 + 26 + 65) - 26);
		expect(gt.percentageLabel).toBe(((gt.marksSum / 1770) * 100).toFixed(2));

		const report = buildYearProgressReport(config, entries);
		expect(report.overall.max).toBe(1770);
	});
});

describe('co-scholastic & progress helpers', () => {
	it('KG co-scholastic matrix respects WS_ACT applicability and computes grades', () => {
		const config = getClassResultConfig('NURSERY');
		const draft = createStudentDraft({ id: 's1', class: 'NURSERY' }, config, null);
		draft.terms.HALFYR.coScholastic.ENG_ORAL = 'A+';
		draft.terms.II_TERM.coScholastic.ENG_ORAL = 'A';
		draft.terms.ANN.coScholastic.ENG_ORAL = 'B+';
		draft.terms.HALFYR.coScholastic.WS_ACT = 'B+';
		draft.terms.ANN.coScholastic.WS_ACT = 'B+';

		const matrix = buildKgCoScholasticMatrix(config, draft);
		const oral = matrix.find((r) => r.id === 'ENG_ORAL');
		expect(oral.cells.map((c) => c.grade)).toEqual(['A+', 'A', 'B+']);
		expect(oral.grandGrade).toBe('A');
		const ws = matrix.find((r) => r.id === 'WS_ACT');
		expect(ws.cells[1]).toEqual({ termId: 'II_TERM', applicable: false, grade: '' });
		expect(ws.cells[0].grade).toBe('B+');
		expect(ws.cells[2].grade).toBe('B+');
	});

	it('buildYearProgressReport builds a KG overall line graph across Term 1, Half Yearly, Term 2, Annual', () => {
		const config = getClassResultConfig('LKG');
		const entries = entriesFrom(config, {
			I_TERM: fillKgTerm(
				config,
				'I_TERM',
				[
					[30, 10, 10],
					[30, 10, 10],
					[30, 10, 10]
				],
				{},
				{ result: 'PASS', rank: 'I', attendance: '50/52' }
			),
			HALFYR: fillKgTerm(config, 'HALFYR', [
				[30, 8, 8],
				[28, 8, 8],
				[30, 10, 10]
			]),
			II_TERM: createTermDraft(config, 'II_TERM'),
			ANN: createTermDraft(config, 'ANN')
		});
		const report = buildYearProgressReport(config, entries, 700, 330);

		expect(report.hasAnyMarks).toBe(true);
		expect(report.milestones).toHaveLength(4);
		expect(report.milestones.map((m) => m.axisLabel)).toEqual([
			'Term 1',
			'Half Yearly',
			'Term 2',
			'Annual'
		]);
		expect(report.milestones.map((m) => m.percentLabel)).toEqual(['100.00', '93.33', '', '']);
		expect(report.milestones[0]).toMatchObject({
			kind: 'term',
			result: 'PASS',
			rank: 'I',
			marksLabel: '150/150'
		});
		// Overall percentage is out of the full-year max (600 for LKG), minus any ML exclusions.
		expect(report.overall.value).toBe(290);
		expect(report.overall.max).toBe(600);
		expect(report.overall.percentLabel).toBe('48.33%');

		const c = report.chart;
		expect(c.milestones).toHaveLength(4);
		expect(c.points).toHaveLength(2); // empty terms skipped on line
		expect(c.hasLine).toBe(true);
		expect(c.linePath.startsWith('M ')).toBe(true);
		expect(c.areaPath.endsWith('Z')).toBe(true);
		expect(c.milestones[0].y).toBeCloseTo(c.topY, 1); // 100% sits at top of plot
		expect(c.milestones[2].hasValue).toBe(false);
		expect(c.milestones[2].y).toBeNull();
		for (const m of c.milestones) {
			expect(m.pill.y).toBeGreaterThanOrEqual(0);
			expect(m.axisY2).toBeLessThan(330);
		}
		// Adjacent label pills never overlap horizontally
		for (let i = 1; i < c.milestones.length; i++) {
			const prevRight = c.milestones[i - 1].pill.x + c.milestones[i - 1].pill.width;
			expect(c.milestones[i].pill.x).toBeGreaterThan(prevRight);
		}

		const nurseryConfig = getClassResultConfig('NURSERY');
		const nurseryEntries = getTermsForClass(nurseryConfig).map((t) => ({
			id: t.id,
			name: t.name,
			model: buildTermReportModel(nurseryConfig, t.id, createTermDraft(nurseryConfig, t.id))
		}));
		const nursery = buildYearProgressReport(nurseryConfig, nurseryEntries);
		expect(nursery.milestones.map((m) => m.axisLabel)).toEqual(['Half Yearly', 'Term 2', 'Annual']);
	});

	it('buildYearProgressReport plots primary milestones UT1 → Half Yearly → UT2 → Annual excluding grace & grade rows', () => {
		const config = getClassResultConfig('III');
		const marksSubjects = Object.keys(createTermDraft(config, 'I_TERM').scholastic).filter(
			(sub) => {
				const rows = buildTermReportModel(config, 'I_TERM').rows;
				return rows.find((r) => r.id === sub)?.type === 'MARKS';
			}
		);
		const marksCount = marksSubjects.length;

		const t1 = createTermDraft(config, 'I_TERM');
		for (const sub of marksSubjects) {
			t1.scholastic[sub].UT1 = { status: 'NORMAL', marks: 15, grace: 5 }; // grace must NOT be added
			t1.scholastic[sub].HALFYREX = { status: 'NORMAL', marks: 56, grace: '' }; // 56/70 = 80%
		}
		const t2 = createTermDraft(config, 'II_TERM');
		for (const sub of marksSubjects) {
			t2.scholastic[sub].UT2 = { status: 'NORMAL', marks: 24, grace: '' }; // 24/30 = 80%
		}
		const entries = entriesFrom(config, { I_TERM: t1, II_TERM: t2 });
		const report = buildYearProgressReport(config, entries, 700, 400);

		expect(report.milestones.map((m) => m.label)).toEqual(['UT1', 'Half Yearly', 'UT2', 'Annual']);
		expect(report.milestones.map((m) => m.percent)).toEqual([50, 80, 80, null]);
		expect(report.milestones[0]).toMatchObject({
			kind: 'exam',
			perSubjectMax: 30,
			value: 15 * marksCount,
			max: 30 * marksCount,
			marksLabel: `${15 * marksCount}/${30 * marksCount}`
		});
		expect(report.milestones[1]).toMatchObject({
			perSubjectMax: 70,
			max: 70 * marksCount
		});
		expect(report.milestones[3].hasMarks).toBe(false);
		expect(report.milestones[3].marksLabel).toBe('—');

		// 3 entered milestones -> 3 points on the line even though Annual is empty
		expect(report.chart.points).toHaveLength(3);
		expect(report.chart.hasLine).toBe(true);
		expect(report.chart.milestones[3].hasValue).toBe(false);

		// Empty data keeps X-axis milestone labels but draws no line/points
		const empty = buildYearProgressReport(config, []);
		expect(empty.hasAnyMarks).toBe(false);
		expect(empty.overall.percentLabel).toBe('—');
		expect(empty.chart.points).toEqual([]);
		expect(empty.chart.linePath).toBe('');
		expect(empty.chart.areaPath).toBe('');
		expect(empty.chart.hasLine).toBe(false);
		expect(empty.chart.milestones.map((m) => m.axisLabel)).toEqual([
			'UT1',
			'Half Yearly',
			'UT2',
			'Annual'
		]);
	});

	it('buildYearProgressReport keeps ORAL marks out of the 4 primary milestone exam totals for classes I–II', () => {
		const config = getClassResultConfig('I');
		const t1 = createTermDraft(config, 'I_TERM');
		const model0 = buildTermReportModel(config, 'I_TERM', t1);
		const marksRows = model0.rows.filter((r) => r.type === 'MARKS');
		for (const r of marksRows) {
			t1.scholastic[r.id].UT1 = { status: 'NORMAL', marks: 10, grace: '' }; // 10/20 = 50%
			t1.scholastic[r.id].ORAL = { status: 'NORMAL', marks: 20, grace: '' }; // full marks in ORAL
		}
		const report = buildYearProgressReport(config, entriesFrom(config, { I_TERM: t1 }));
		expect(report.milestones.map((m) => m.label)).toEqual(['UT1', 'Half Yearly', 'UT2', 'Annual']);
		// If ORAL were mixed into UT1 the percent would rise above 50%.
		expect(report.milestones[0].percent).toBe(50);
		expect(report.milestones[0].max).toBe(20 * marksRows.length);
		expect(report.milestones[0].perSubjectMax).toBe(20);
	});

	it('averageGradeLabel ignores ML/AB/empty entries', () => {
		expect(averageGradeLabel(['A', 'ML', 'AB', ''])).toBe('A');
		expect(averageGradeLabel([])).toBe('');
	});
});
