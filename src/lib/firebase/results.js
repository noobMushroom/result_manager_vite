import {
	collection,
	doc,
	getDoc,
	getDocs,
	query,
	setDoc,
	where,
	serverTimestamp
} from 'firebase/firestore';

import { db } from './firestore';

const results = collection(db, 'results');
const IN_QUERY_LIMIT = 10;

export async function getStudentResult(studentId) {
	if (!studentId) return null;
	const snapshot = await getDoc(doc(results, studentId));
	return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function getResultsByClasses(classes) {
	const unique = [
		...new Set((classes ?? []).map((value) => String(value ?? '').trim()).filter(Boolean))
	];
	if (unique.length === 0) return [];

	const groups = [];
	for (let i = 0; i < unique.length; i += IN_QUERY_LIMIT) {
		groups.push(unique.slice(i, i + IN_QUERY_LIMIT));
	}

	const snapshots = await Promise.all(
		groups.map((group) => getDocs(query(results, where('class', 'in', group))))
	);

	return snapshots
		.flatMap((snapshot) => snapshot.docs)
		.map((doc) => ({
			id: doc.id,
			...doc.data()
		}));
}

// Partial write: updates only the given term paths (`terms.<termId>`) and, for classes 1-8,
// the whole-year `coScholastic` map. Other terms already in Firestore are left untouched.
export async function saveStudentResultTerms({
	student,
	reportFamily,
	termsPayloads,
	coScholasticPayload = null,
	user
}) {
	if (!student?.id) throw new Error('Missing student ID for result.');
	const termIds = Object.keys(termsPayloads ?? {});
	if (termIds.length === 0 && !coScholasticPayload) {
		throw new Error('Nothing to save to Firestore.');
	}

	const nowIso = new Date().toISOString();
	const data = {
		studentId: student.id,
		class: student.class ?? '',
		section: student.section || 'None',
		reportFamily: reportFamily ?? '',
		updatedAt: serverTimestamp(),
		updatedBy: user?.uid ?? null,
		updatedByEmail: user?.email ?? null
	};

	for (const termId of termIds) {
		data[`terms.${termId}`] = { ...termsPayloads[termId], updatedAt: nowIso };
	}

	if (coScholasticPayload) {
		data.coScholastic = coScholasticPayload;
		data.coScholasticUpdatedAt = nowIso;
	}

	await setDoc(doc(results, student.id), data, { merge: true });
	return nowIso;
}

export function formatResultError(err) {
	if (!err) return 'Unknown Firestore error.';
	const message = err.message || String(err);
	return err.code ? `[${err.code}] ${message}` : message;
}
