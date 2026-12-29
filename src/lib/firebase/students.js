import {
	collection,
	doc,
	getDocs,
	getDoc,
	addDoc,
	updateDoc,
	deleteDoc,
	query,
	where,
	serverTimestamp
} from 'firebase/firestore';

import { db } from './firestore';

const students = collection(db, 'students');
const IN_QUERY_LIMIT = 10;

export async function getStudents() {
	const snapshot = await getDocs(students);

	return snapshot.docs.map((doc) => ({
		id: doc.id,
		...doc.data()
	}));
}

export async function getStudentsByClasses(classes) {
	const unique = [
		...new Set((classes ?? []).map((value) => String(value ?? '').trim()).filter(Boolean))
	];
	if (unique.length === 0) return [];

	const groups = [];
	for (let i = 0; i < unique.length; i += IN_QUERY_LIMIT) {
		groups.push(unique.slice(i, i + IN_QUERY_LIMIT));
	}

	const snapshots = await Promise.all(
		groups.map((group) => getDocs(query(students, where('class', 'in', group))))
	);

	return snapshots
		.flatMap((snapshot) => snapshot.docs)
		.map((doc) => ({
			id: doc.id,
			...doc.data()
		}));
}

export async function getStudentById(id) {
	if (!id) return null;
	const snapshot = await getDoc(doc(students, id));

	return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function addStudent(studentData) {
	const docRef = await addDoc(collection(db, 'students'), {
		...studentData,
		createdAt: serverTimestamp()
	});

	return docRef.id;
}

export async function updateStudent(id, data) {
	return updateDoc(doc(db, 'students', id), data);
}

export async function deleteStudent(id) {
	return deleteDoc(doc(db, 'students', id));
}
