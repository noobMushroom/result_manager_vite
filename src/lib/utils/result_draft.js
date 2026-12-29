const STORAGE_PREFIX = 'sj_result_draft_v1:';

export function draftStorageKey(studentId) {
	return `${STORAGE_PREFIX}${studentId}`;
}

export function loadStoredDraft(studentId) {
	if (!studentId || typeof localStorage === 'undefined') return null;
	try {
		const raw = localStorage.getItem(draftStorageKey(studentId));
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		return parsed && typeof parsed === 'object' ? parsed : null;
	} catch (err) {
		console.warn('Could not read saved result draft:', err);
		return null;
	}
}

export function saveStoredDraft(studentId, draft) {
	if (!studentId) throw new Error('Missing student ID for result draft.');
	if (typeof localStorage === 'undefined') {
		throw new Error('Local storage is not available in this browser.');
	}
	localStorage.setItem(draftStorageKey(studentId), JSON.stringify(draft));
}

export function removeStoredDraft(studentId) {
	if (!studentId || typeof localStorage === 'undefined') return;
	localStorage.removeItem(draftStorageKey(studentId));
}
