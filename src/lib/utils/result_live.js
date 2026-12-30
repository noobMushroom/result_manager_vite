import {
	collection,
	doc,
	getDocFromServer,
	getDocsFromServer,
	onSnapshot,
	query,
	serverTimestamp,
	setDoc,
	where
} from 'firebase/firestore';

import { db } from '#lib/firebase/firestore.js';

const results = collection(db, 'results');

function toResultDoc(snapshot) {
	return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

// Partial write using a nested `terms` map (never literal "terms.<id>" keys).
// setDoc with merge:true deep-merges the nested map, so other saved terms are preserved.
export async function saveStudentResultTermsToCloud({
	student,
	reportFamily,
	termsPayloads = {},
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
	if (termIds.length > 0) {
		data.terms = {};
		for (const termId of termIds) {
			data.terms[termId] = { ...termsPayloads[termId], updatedAt: nowIso };
		}
	}
	if (coScholasticPayload) {
		data.coScholastic = coScholasticPayload;
		data.coScholasticUpdatedAt = nowIso;
	}

	await setDoc(doc(results, student.id), data, { merge: true });
	return nowIso;
}

// Forces a real server read (bypasses the offline cache). Useful both as a manual
// refresh and to surface the exact Firestore error behind a stale cached snapshot.
export async function fetchStudentResultFromServer(studentId) {
	if (!studentId) return null;
	return toResultDoc(await getDocFromServer(doc(results, studentId)));
}

// Live listener for one student's result document. Fires immediately with any cached
// snapshot and again whenever another device saves marks to Firestore.
export function subscribeToStudentResult(studentId, onData, onError) {
	if (!studentId) return () => {};
	return onSnapshot(
		doc(results, studentId),
		(snapshot) => onData(toResultDoc(snapshot), snapshot.metadata.fromCache),
		onError
	);
}

export async function fetchClassResultsFromServer(classKey) {
	const key = String(classKey ?? '').trim();
	if (!key) return [];
	const snapshot = await getDocsFromServer(query(results, where('class', '==', key)));
	return snapshot.docs.map(toResultDoc);
}

// Live listener for all result documents in one class (used for auto ranks).
export function subscribeToClassResults(classKey, onData, onError) {
	const key = String(classKey ?? '').trim();
	if (!key) return () => {};
	return onSnapshot(
		query(results, where('class', '==', key)),
		(snapshot) => onData(snapshot.docs.map(toResultDoc), snapshot.metadata.fromCache),
		onError
	);
}
