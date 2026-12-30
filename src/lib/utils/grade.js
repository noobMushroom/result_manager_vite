export const CLASS_KEYS = [
	'NURSERY',
	'LKG',
	'UKG',
	'I',
	'II',
	'III',
	'IV',
	'V',
	'VI',
	'VII',
	'VIII'
];

export const SECTIONS = ['A', 'B', 'C'];

// Capitalizes the first letter of each word without lowercasing the rest of the name.
export function capitalizeName(value) {
	return String(value ?? '')
		.trim()
		.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

export const CLASS_SORT_ORDER = [
	'VIII',
	'VII',
	'VI',
	'V',
	'IV',
	'III',
	'II',
	'I',
	'UKG',
	'LKG',
	'NURSERY'
];

function classRank(value) {
	const rank = CLASS_SORT_ORDER.indexOf(
		String(value ?? '')
			.trim()
			.toUpperCase()
	);
	return rank === -1 ? CLASS_SORT_ORDER.length : rank;
}

export function sortClassKeys(keys) {
	return [...new Set(keys.map((key) => String(key ?? '').trim()).filter(Boolean))].sort(
		(a, b) => classRank(a) - classRank(b) || a.localeCompare(b, undefined, { numeric: true })
	);
}

export function compareStudents(a, b) {
	const orderA = classRank(a?.class);
	const orderB = classRank(b?.class);

	if (orderA !== orderB) return orderA - orderB;

	return String(a?.name ?? '')
		.trim()
		.localeCompare(String(b?.name ?? '').trim(), undefined, {
			sensitivity: 'base',
			numeric: true
		});
}

export function sortStudents(students) {
	return [...students].sort(compareStudents);
}
