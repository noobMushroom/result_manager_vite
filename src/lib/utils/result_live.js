import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';

import { db } from '#lib/firebase/firestore.js';

const results = collection(db, 'results');

function toResultDoc(snapshot) {
	return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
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
