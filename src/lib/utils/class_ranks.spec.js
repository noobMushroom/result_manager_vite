import { describe, expect, it } from 'vitest';
import { capitalizeName } from './grade.js';
import { computeClassRanks, toRomanRank } from './class_ranks.js';
import { buildTermPayload, createTermDraft, getClassResultConfig } from './result_config.js';

describe('capitalizeName', () => {
	it('capitalizes the first letter of each word while preserving the rest', () => {
		expect(capitalizeName('ram pur')).toBe('Ram Pur');
		expect(capitalizeName('  anita   devi  ')).toBe('Anita   Devi');
		expect(capitalizeName('Md. Rafiq')).toBe('Md. Rafiq');
		expect(capitalizeName('')).toBe('');
	});
});

describe('toRomanRank', () => {
	it('returns Roman numerals for top 10 and empty beyond', () => {
		expect([1, 2, 3, 4, 5, 10].map(toRomanRank)).toEqual(['I', 'II', 'III', 'IV', 'V', 'X']);
		expect(toRomanRank(11)).toBe('');
	});
});

describe('computeClassRanks', () => {
	it('ranks per class section in Roman numerals with dense ties and class-specific caps', () => {
		const students = [
			{ id: 'a1', class: 'VI', section: 'A' },
			{ id: 'a2', class: 'VI', section: 'A' },
			{ id: 'a3', class: 'VI', section: 'A' },
			{ id: 'a4', class: 'VI', section: 'A' },
			{ id: 'a5', class: 'VI', section: 'A' },
			{ id: 'a6', class: 'VI', section: 'A' },
			{ id: 'b1', class: 'VI', section: 'B' }
		];
		const cloudResults = students.map((s, i) => {
			const draft = createTermDraft(getClassResultConfig('VI'), 'I_TERM');
			for (const sub of Object.keys(draft.scholastic)) {
				if (sub === 'DRAW' || sub === 'PT') continue;
				draft.scholastic[sub].UT1 = { status: 'NORMAL', marks: 30 - i, grace: '' };
				draft.scholastic[sub].HALFYREX = { status: 'NORMAL', marks: 70, grace: '' };
			}
			return {
				id: s.id,
				terms: { I_TERM: buildTermPayload(getClassResultConfig('VI'), 'I_TERM', draft) }
			};
		});
		// b1 in section B gets the same score as a1, so it should also be rank I in its own section.
		const ranks = computeClassRanks({
			students,
			cloudResults,
			config: getClassResultConfig('VI')
		});

		expect(ranks.get('a1').terms.I_TERM).toBe('I');
		expect(ranks.get('a2').terms.I_TERM).toBe('II');
		expect(ranks.get('b1').terms.I_TERM).toBe('I');
		expect(ranks.get('a6').terms.I_TERM).toBe(''); // class I-VIII cap at top 5
	});

	it('caps KG ranks at top 10 (I-X)', () => {
		const students = Array.from({ length: 11 }, (_, i) => ({
			id: `k${i}`,
			class: 'LKG',
			section: 'A'
		}));
		const config = getClassResultConfig('LKG');
		const cloudResults = students.map((s, i) => {
			const draft = createTermDraft(config, 'I_TERM');
			for (const sub of Object.keys(draft.scholastic)) {
				draft.scholastic[sub].WRITT = { status: 'NORMAL', marks: 30 - i, grace: '' };
				draft.scholastic[sub].HW = { status: 'NORMAL', marks: 10, grace: '' };
				draft.scholastic[sub].CN = { status: 'NORMAL', marks: 10, grace: '' };
			}
			return { id: s.id, terms: { I_TERM: buildTermPayload(config, 'I_TERM', draft) } };
		});
		const ranks = computeClassRanks({ students, cloudResults, config });
		expect(ranks.get('k0').terms.I_TERM).toBe('I');
		expect(ranks.get('k9').terms.I_TERM).toBe('X');
		expect(ranks.get('k10').terms.I_TERM).toBe('');
	});
});
