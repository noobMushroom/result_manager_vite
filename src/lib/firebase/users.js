import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';

import { db } from './firestore';

const users = collection(db, 'users');

function toUser(snapshot) {
	return snapshot.exists() ? { id: snapshot.id, ...snapshot.data() } : null;
}

export async function getUserById(uid) {
	if (!uid) return null;
	return toUser(await getDoc(doc(users, uid)));
}

export async function getUserByEmail(email) {
	if (!email) return null;
	const snapshot = await getDocs(query(users, where('email', '==', email)));
	return snapshot.empty ? null : toUser(snapshot.docs[0]);
}

export async function getCurrentUserProfile(user) {
	if (!user) return null;
	return (await getUserById(user.uid)) ?? (await getUserByEmail(user.email));
}

export async function getCurrentUserRole(user) {
	const profile = await getCurrentUserProfile(user);
	return profile?.role ?? null;
}

export function isAdminRole(role) {
	return String(role ?? '').toLowerCase() === 'admin';
}

export function getAssignedClasses(profile) {
	if (isAdminRole(profile?.role)) return null;
	const raw =
		profile?.classes ?? profile?.assignedClasses ?? profile?.class ?? profile?.classKey ?? [];
	const values = Array.isArray(raw) ? raw : [raw];
	return [...new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean))];
}
