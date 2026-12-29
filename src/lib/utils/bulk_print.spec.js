import { describe, expect, it } from 'vitest';
import {
	buildBulkDocumentTitle,
	buildBulkEntries,
	filterBulkEntries,
	formatBulkClassLabel,
	getAllowedBulkClasses,
	getBulkReadinessBadge,
	indexResultsByStudentId,
	pickInitialBulkClass
} from './bulk_print.js';
import { CLASS_KEYS, sortClassKeys } from './grade.js';
import {
	createStudentDraft,
	createTermDraft,
	getClassResultConfig,
	getTermsForClass
} from './result_config.js';

function buildFilledTerm(config, termId, mark = 15) {
	const term = createTermDraft(config, termId);
	for (const cells of Object.values(term.scholastic)) {
		for (const examId of Object.keys(cells)) {
			if (typeof cells[examId] === 'string') cells[examId] = 'A';
			else cells[examId] = { status: 'NORMAL', marks: mark, grace: '' };
		}
	}
	return term;
}

function buildStoredResult(
	student,
	{ fillAll = true, mark = 15, updatedAt = '2026-02-01T10:00:00.000Z' } = {}
) {
	const config = getClassResultConfig(student.class);
	const draft = createStudentDraft(student, config, null);
	const terms = getTermsForClass(config);
	for (const term of terms) {
		draft.terms[term.id] = buildFilledTerm(config, term.id, mark);
		draft.termUpdatedAt[term.id] = updatedAt;
	}
	draft.updatedAt = updatedAt;
	const stored = {
		studentId: student.id,
		class: student.class,
		terms: draft.terms,
		termUpdatedAt: draft.termUpdatedAt,
		updatedAt
	};
	if (!fillAll) {
		const firstScholastic = draft.terms[terms[0].id].scholastic;
		const firstSubjectId = Object.keys(firstScholastic)[0];
		const firstExamId = Object.keys(firstScholastic[firstSubjectId] ?? {})[0];
		if (
			firstSubjectId &&
			firstExamId &&
			typeof firstScholastic[firstSubjectId][firstExamId] !== 'string'
		) {
			draft.terms[terms[0].id].scholastic[firstSubjectId][firstExamId] = {
				status: 'NORMAL',
				marks: null,
				grace: ''
			};
			stored.terms[terms[0].id] = draft.terms[terms[0].id];
		}
	}
	return stored;
}

describe('bulk print helpers', () => {
	it('formats class labels and restricts classes to role scope', () => {
		expect(formatBulkClassLabel('NURSERY')).toBe('Nursery');
		expect(formatBulkClassLabel('lkg')).toBe('LKG');
		expect(formatBulkClassLabel(' iii ')).toBe('Class III');

		const adminClasses = getAllowedBulkClasses({ isAdmin: true, assignedClasses: [] });
		expect(adminClasses).toHaveLength(CLASS_KEYS.length);
		expect(new Set(adminClasses)).toEqual(new Set(CLASS_KEYS));

		const teacherClasses = getAllowedBulkClasses({
			isAdmin: false,
			assignedClasses: ['iii', 'III', 'LKG', 'NOT_A_CLASS', '']
		});
		expect(teacherClasses).toEqual(sortClassKeys(['III', 'LKG']));
		expect(getAllowedBulkClasses({ isAdmin: false, assignedClasses: [] })).toEqual([]);

		expect(pickInitialBulkClass(teacherClasses, 'lkg')).toBe('LKG');
		expect(pickInitialBulkClass(teacherClasses, 'VIII')).toBe(teacherClasses[0]);
		expect(pickInitialBulkClass([], 'III')).toBe('');
	});

	it('indexes cloud results by document id with studentId fallback', () => {
		const byId = indexResultsByStudentId([
			{ id: 'doc-1', studentId: 's-1', marker: 'primary' },
			{ id: 'doc-2', studentId: 's-2', marker: 'other' },
			{ studentId: 's-3', marker: 'fallback' }
		]);
		expect(byId.get('doc-1').marker).toBe('primary');
		expect(byId.get('s-1').marker).toBe('primary');
		expect(byId.get('s-2').marker).toBe('other');
		expect(byId.get('s-3').marker).toBe('fallback');
	});

	it('builds sorted class-scoped entries merging cloud and newer local drafts with readiness', () => {
		const aarav = { id: 'a1', name: 'Aarav', class: 'III', admissionNo: 101, section: 'A' };
		const zara = { id: 'z9', name: 'Zara', class: 'III', admissionNo: 109, section: 'B' };
		const mira = { id: 'm5', name: 'mira', class: 'III', admissionNo: 105, section: 'A' };
		const otherClass = { id: 'o2', name: 'Other', class: 'IV', admissionNo: 12 };

		const cloudAarav = buildStoredResult(aarav, { mark: 12 });
		const cloudZara = buildStoredResult(zara, { fillAll: false });

		// Local draft for Aarav has a newer updatedAt on term 1 only.
		const localAarav = buildStoredResult(aarav, { mark: 18 });
		const config = getClassResultConfig('III');
		const firstTermId = getTermsForClass(config)[0].id;
		const olderTerm2 = structuredClone(cloudAarav.terms[getTermsForClass(config)[1].id]);
		localAarav.terms = {
			[firstTermId]: localAarav.terms[firstTermId],
			[getTermsForClass(config)[1].id]: olderTerm2
		};
		localAarav.termUpdatedAt = {
			[firstTermId]: '2026-03-01T10:00:00.000Z',
			[getTermsForClass(config)[1].id]: '2026-01-01T10:00:00.000Z'
		};

		const localDrafts = new Map([['a1', localAarav]]);
		const entries = buildBulkEntries({
			classKey: 'iii',
			students: [zara, otherClass, mira, aarav],
			cloudResults: [cloudAarav, cloudZara],
			loadLocalDraft: (id) => localDrafts.get(id) ?? null
		});

		expect(entries.map((e) => e.student.id)).toEqual(['a1', 'm5', 'z9']);
		expect(entries[0].readiness).toBe('ready');
		expect(entries[0].hasLocalDraft).toBe(true);
		expect(entries[0].hasCloudDoc).toBe(true);
		expect(entries[0].draft.terms[firstTermId]).toBeDefined();

		const mergedFirstScholastic = entries[0].draft.terms[firstTermId].scholastic;
		const firstSub = Object.keys(mergedFirstScholastic)[0];
		const firstEx = Object.keys(mergedFirstScholastic[firstSub])[0];
		expect(Number(mergedFirstScholastic[firstSub][firstEx].marks)).toBe(18);

		expect(entries[1].readiness).toBe('empty');
		expect(entries[1].hasCloudDoc).toBe(false);
		expect(entries[1].hasLocalDraft).toBe(false);
		expect(entries[2].readiness).toBe('partial');
		expect(entries[2].hasLocalDraft).toBe(false);
	});

	it('filters entries by name, admission number or section without losing order', () => {
		const entries = [
			{ student: { id: '1', name: 'Aarav Sharma', admissionNo: 101, section: 'A' } },
			{ student: { id: '2', name: 'Zara Khan', admissionNo: 102, section: 'B' } },
			{ student: { id: '3', name: 'Anaya Rao', admissionNo: 203, section: 'A' } }
		];
		expect(filterBulkEntries(entries, '').map((e) => e.student.id)).toEqual(['1', '2', '3']);
		expect(filterBulkEntries(entries, 'aarav').map((e) => e.student.id)).toEqual(['1']);
		expect(filterBulkEntries(entries, ' 102 ').map((e) => e.student.id)).toEqual(['2']);
		expect(filterBulkEntries(entries, 'a').map((e) => e.student.id)).toEqual(['1', '2', '3']);
		expect(filterBulkEntries(entries, 'khan').map((e) => e.student.id)).toEqual(['2']);
	});

	it('produces clean bulk titles without the site name and readable badges', () => {
		expect(buildBulkDocumentTitle('iii', 20, 20)).toBe('Class III Results');
		expect(buildBulkDocumentTitle('NURSERY', 20, 20)).toBe('Nursery Results');
		expect(buildBulkDocumentTitle('iii', 3, 20)).toBe('Class III Results (3 of 20)');
		for (const title of [
			buildBulkDocumentTitle('iii', 20, 20),
			buildBulkDocumentTitle('iii', 3, 20)
		]) {
			expect(title.toLowerCase()).not.toContain('result manager');
		}

		const readyBadge = getBulkReadinessBadge({
			readiness: 'ready',
			overview: { terms: [], startedTerms: 2, totalTerms: 2, completedTerms: 2 }
		});
		expect(readyBadge.label).toBe('Ready 2/2');
		const emptyBadge = getBulkReadinessBadge({
			readiness: 'empty',
			overview: { terms: [], startedTerms: 0, totalTerms: 2, completedTerms: 0 }
		});
		expect(emptyBadge.label).toBe('No marks yet');
	});
});
