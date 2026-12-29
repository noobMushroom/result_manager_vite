import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import StudentResultCard from './StudentResultCard.svelte';
import {
	buildTermPayload,
	createTermDraft,
	getClassResultConfig,
	getExamsForTerm,
	getScholasticSubjects,
	getTermsForClass
} from '../utils/result_config.js';

function makeStudentWithResult(className, studentId) {
	const config = getClassResultConfig(className);
	const terms = {};
	for (const term of getTermsForClass(config)) {
		const draft = createTermDraft(config, term.id);
		draft.result = 'PASS';
		draft.rank = 'II';
		draft.attendance = '180/200';
		draft.remark = 'Excellent, keep it up';
		const exams = getExamsForTerm(config, term.id);
		for (const sub of getScholasticSubjects(config).filter((s) => s.type === 'MARKS')) {
			for (const ex of exams) {
				const cell = draft.scholastic[sub.id][ex.id];
				const value = String(Math.round(ex.maxMarks * 0.85));
				if (cell && typeof cell === 'object') cell.marks = value;
				else draft.scholastic[sub.id][ex.id] = { status: 'NORMAL', marks: value, grace: '' };
			}
		}
		terms[term.id] = buildTermPayload(config, term.id, draft);
	}
	const isKg = className === 'NURSERY' || className === 'LKG' || className === 'UKG';
	return {
		student: {
			id: studentId,
			name: 'Test Student',
			class: className,
			section: 'A',
			admissionNo: 1234
		},
		result: {
			studentId,
			terms,
			...(isKg
				? {}
				: {
						coScholastic: {
							PROFILE: ['A', 'B+', 'A', 'A', 'B+'],
							ACTIVITY: ['A', 'A', 'B+', 'A', 'A', 'B+', 'A', 'A', 'A']
						}
					})
		}
	};
}

describe('StudentResultCard rendering', () => {
	for (const cls of ['NURSERY', 'LKG', 'UKG', 'I', 'VIII']) {
		it(`renders two-page full report for ${cls} with grand totals, summary and page-2 co-scholastic/progress`, () => {
			const { student, result } = makeStudentWithResult(cls, `s-${cls}`);
			const { body } = render(StudentResultCard, {
				props: { student, result, mode: 'full', theme: 'paper', viewMode: 'all' }
			});
			expect(body).toContain('data-testid="result-sheet"');
			expect(body).toContain('data-testid="result-sheet-back"');
			expect(body).toContain('data-testid="term-summary-table"');
			expect(body).toContain('data-testid="grand-total-header"');
			expect(body).toContain('Excellent, keep it up');
			// Single overall line graph on page 2, no bars, pie charts or subject chart cards
			const isKg = ['NURSERY', 'LKG', 'UKG'].includes(cls);
			expect(body).toContain('data-testid="year-progress-panel"');
			expect(body).toContain('data-testid="year-progress-chart"');
			expect(body).toContain('data-testid="year-progress-line"');
			expect(body).not.toContain('year-bar-label-');
			expect(body).not.toContain('overall-pie-chart');
			expect(body).not.toContain('overall-pie-panel');
			expect(body).not.toContain('subject-chart-card');
			expect((body.match(/data-testid="year-milestone-card-/g) || []).length).toBe(
				isKg ? getTermsForClass(getClassResultConfig(cls)).length : 4
			);
			if (isKg) {
				for (const label of ['Term 1', 'Half Yearly', 'Term 2', 'Annual']) {
					if (cls !== 'NURSERY' || label !== 'Term 1') expect(body).toContain(label);
				}
			} else {
				for (const id of ['UT1', 'HALFYREX', 'UT2', 'ANNEX']) {
					expect(body).toContain(`data-testid="year-axis-label-${id}"`);
				}
			}
			// Page-number footers removed from both pages
			expect(body).not.toContain('Page 1 of 2');
			expect(body).not.toContain('Page 2 of 2');
			expect(body).not.toContain('Front · Page');
			// One watermark logo per page (2 pages total)
			expect((body.match(/class="page-watermark /g) || []).length).toBe(2);
			expect((body.match(/class="page-watermark-img /g) || []).length).toBe(2);
			// Bordered Class pill replaces Date of Birth under Annual Report; no DOB anywhere
			expect(body).toContain('data-testid="masthead-class"');
			expect(body).not.toContain('masthead-dob');
			expect(body).not.toContain('Date of Birth');
			expect(body).toContain('particulars-grid');
			expect(body).toContain('particular-cell');
			const mastheadClassHtml = body.slice(
				body.indexOf('data-testid="masthead-class"'),
				body.indexOf('data-testid="masthead-class"') + 400
			);
			expect(mastheadClassHtml).toContain(
				cls === 'NURSERY' ? 'NURSERY' : cls === 'LKG' ? 'L.K.G' : cls === 'UKG' ? 'U.K.G' : cls
			);
			// No percentage beside Grand Total value
			const gtStart = body.indexOf('data-testid="grand-total-bar"');
			const gtEnd = body.indexOf('data-testid="grand-total-value"');
			const gtSection = body.slice(gtStart, body.indexOf('</div></div></section>', gtEnd));
			expect(gtSection).not.toContain('%');
			// Page 2 (duplex back) carries no school name or student identity
			const backHtml = body.slice(body.indexOf('data-testid="result-sheet-back"'));
			expect(backHtml).not.toContain('SAINT JAMES SCHOOL');
			expect(backHtml).not.toContain(student.name);
			expect(backHtml).not.toContain('PAURI GARHWAL');
			expect(backHtml).not.toContain('Class :');
			expect(backHtml).not.toContain(`year-grad-${student.id}`);
		});

		it(`renders compact card mode for ${cls}`, () => {
			const { student, result } = makeStudentWithResult(cls, `c-${cls}`);
			const { body } = render(StudentResultCard, {
				props: { student, result, mode: 'card', theme: 'paper' }
			});
			expect(body).not.toContain('data-testid="result-sheet-back"');
			expect(body).toContain(student.name);
		});
	}

	it('renders inline 28*(G7) grace marks and adds them into totals without (G...) suffixes', () => {
		const config = getClassResultConfig('NURSERY');
		const term = createTermDraft(config, 'HALFYR');
		const exams = getExamsForTerm(config, 'HALFYR');
		for (const sub of getScholasticSubjects(config).filter((s) => s.type === 'MARKS')) {
			for (const ex of exams) {
				term.scholastic[sub.id][ex.id] = { status: 'NORMAL', marks: '28', grace: '' };
			}
		}
		term.scholastic.ENG.WRITT.grace = '7';
		const student = {
			id: 's-grace',
			name: 'Grace Student',
			class: 'NURSERY',
			section: 'A',
			admissionNo: 1
		};
		const result = {
			studentId: student.id,
			terms: { HALFYR: buildTermPayload(config, 'HALFYR', term) }
		};
		const { body } = render(StudentResultCard, {
			props: { student, result, mode: 'full', theme: 'paper' }
		});
		expect(body).toContain('28*(G7)');
		const graceCell = body.match(/<td[^>]*>[\s\S]*?28\*\(G7\)[\s\S]*?<\/td>/)?.[0];
		expect(graceCell).toBeTruthy();
		expect(graceCell).not.toContain('<span');
		expect([...body.matchAll(/\(G\d+\)/g)]).toHaveLength(1);
		expect(body).not.toContain('grace-suffix');
	});
});
