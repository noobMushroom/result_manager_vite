<script>
	import { resolve } from '$app/paths';
	import { CLASS_KEYS, SECTIONS, sortClassKeys, sortStudents } from '#lib/utils/grade.js';
	import {
		deleteStudent,
		getStudents,
		getStudentsByClasses,
		updateStudent
	} from '#lib/firebase/students.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';
	import { getAssignedClasses, getCurrentUserProfile, isAdminRole } from '#lib/firebase/users.js';

	let students = $state([]);
	let loading = $state(true);
	let error = $state('');
	let actionError = $state('');
	let isAdmin = $state(false);
	let roleLoading = $state(true);
	let assignedClasses = $state([]);

	let editingStudent = $state(null);
	let editForm = $state({
		name: '',
		admissionNo: '',
		motherName: '',
		fatherName: '',
		dob: '',
		class: '',
		section: 'None'
	});
	let savingEdit = $state(false);

	let deletingStudent = $state(null);
	let deleting = $state(false);

	let search = $state('');
	let classFilter = $state('all');
	let sectionFilter = $state('all');

	const skeletonIds = [0, 1, 2, 3, 4, 5];

	const sectionTheme = {
		A: {
			pill: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200',
			avatar: 'from-cyan-500 to-blue-600 shadow-cyan-950/50'
		},
		B: {
			pill: 'border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-200',
			avatar: 'from-fuchsia-500 to-violet-600 shadow-fuchsia-950/50'
		},
		C: {
			pill: 'border-amber-400/30 bg-amber-500/10 text-amber-200',
			avatar: 'from-amber-500 to-orange-600 shadow-amber-950/50'
		},
		None: {
			pill: 'border-slate-500/40 bg-slate-500/10 text-slate-300',
			avatar: 'from-indigo-500 to-violet-600 shadow-indigo-950/50'
		}
	};

	const primaryButton =
		'inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 to-fuchsia-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-indigo-500 hover:to-fuchsia-500 focus:ring-2 focus:ring-fuchsia-400/50 focus:ring-offset-2 focus:ring-offset-slate-950 focus:outline-none active:scale-[0.98]';
	const secondaryButton =
		'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-fuchsia-400/50 focus:outline-none active:scale-[0.98]';
	const deleteButton =
		'inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition hover:border-rose-400/50 hover:bg-rose-500/20 focus:ring-2 focus:ring-rose-400/50 focus:outline-none active:scale-[0.98] disabled:opacity-50';
	const fieldClass =
		'w-full rounded-xl border border-slate-700/80 bg-slate-800/60 px-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 shadow-inner shadow-black/20 outline-none transition duration-200 focus:border-fuchsia-400/70 focus:bg-slate-800 focus:ring-2 focus:ring-fuchsia-500/25';

	let loadToken = 0;

	async function loadStudents(classes, token) {
		loading = true;
		error = '';
		try {
			const result = classes === null ? await getStudents() : await getStudentsByClasses(classes);
			if (token === loadToken) students = result;
		} catch (err) {
			console.error(err);
			if (token === loadToken) {
				error = err?.message || 'Failed to load students. Please try again.';
			}
		} finally {
			if (token === loadToken) loading = false;
		}
	}

	$effect(() => {
		if ($authLoading) return;
		const user = $currentUser;
		const token = ++loadToken;
		let active = true;
		roleLoading = true;
		loading = true;
		error = '';

		(async () => {
			let classes = null;
			if (user) {
				try {
					const profile = await getCurrentUserProfile(user);
					if (!active) return;
					isAdmin = isAdminRole(profile?.role);
					classes = isAdmin ? null : getAssignedClasses(profile);
				} catch (err) {
					console.error(err);
					if (!active) return;
					isAdmin = false;
					classes = [];
				}
			} else {
				isAdmin = false;
			}

			if (!active) return;
			assignedClasses = classes;
			roleLoading = false;
			await loadStudents(classes, token);
		})();

		return () => {
			active = false;
		};
	});

	function openEdit(student) {
		actionError = '';
		editingStudent = student;
		editForm = {
			name: student.name ?? '',
			admissionNo: student.admissionNo ?? '',
			motherName: student.motherName ?? '',
			fatherName: student.fatherName ?? '',
			dob: student.dob ?? '',
			class: student.class ?? '',
			section: student.section || 'None'
		};
	}

	function closeEdit() {
		if (savingEdit) return;
		editingStudent = null;
	}

	async function saveEdit(event) {
		if (!editingStudent) return;
		event.preventDefault();
		if (!isAdmin && !classOptions.includes(String(editForm.class ?? ''))) {
			actionError = 'You can only assign students to your assigned classes.';
			return;
		}
		savingEdit = true;
		actionError = '';
		try {
			const updates = { ...editForm };
			const id = editingStudent.id;
			await updateStudent(id, updates);
			students = students.map((student) =>
				student.id === id ? { ...student, ...updates } : student
			);
			editingStudent = null;
		} catch (err) {
			console.error(err);
			actionError = err?.message || 'Failed to update student. Please try again.';
		} finally {
			savingEdit = false;
		}
	}

	function openDelete(student) {
		actionError = '';
		deletingStudent = student;
	}

	function closeDelete() {
		if (deleting) return;
		deletingStudent = null;
	}

	async function confirmDelete() {
		if (!deletingStudent) return;
		deleting = true;
		actionError = '';
		try {
			const id = deletingStudent.id;
			await deleteStudent(id);
			students = students.filter((student) => student.id !== id);
			deletingStudent = null;
		} catch (err) {
			console.error(err);
			actionError = err?.message || 'Failed to delete student. Please try again.';
		} finally {
			deleting = false;
		}
	}

	function handleKeydown(event) {
		if (event.key !== 'Escape') return;
		if (deletingStudent) closeDelete();
		else if (editingStudent) closeEdit();
	}

	function clearFilters() {
		search = '';
		classFilter = 'all';
		sectionFilter = 'all';
	}

	function initials(name) {
		return (name || '?')
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('');
	}

	function formatDob(value) {
		if (!value || typeof value !== 'string') return '—';
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
		if (!match) return value;
		const [, year, month, day] = match.map(Number);
		return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'short',
			year: 'numeric'
		});
	}

	function formatCreatedAt(value) {
		if (!value) return '—';
		const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
		return Number.isNaN(date.getTime())
			? '—'
			: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
	}

	let scopedStudents = $derived(
		assignedClasses === null
			? students
			: students.filter((student) => assignedClasses.includes(student.class))
	);

	let availableClasses = $derived(
		sortClassKeys(scopedStudents.map((student) => String(student.class ?? '').trim()))
	);

	let availableSections = $derived(
		[...SECTIONS, 'None'].filter((sec) =>
			scopedStudents.some((student) => (student.section || 'None') === sec)
		)
	);

	let classOptions = $derived(
		sortClassKeys(assignedClasses === null ? CLASS_KEYS : (assignedClasses ?? []))
	);
	let classFilterOptions = $derived(sortClassKeys([...classOptions, ...availableClasses]));
	let sectionFilterOptions = [...SECTIONS, 'None'];
	let editClassOptions = $derived(
		sortClassKeys([...classOptions, String(editForm.class ?? '').trim()])
	);

	function isIncomplete(student) {
		return ['admissionNo', 'motherName', 'fatherName', 'dob'].some(
			(field) => !String(student?.[field] ?? '').trim()
		);
	}

	let hasFilters = $derived(
		search.trim() !== '' || classFilter !== 'all' || sectionFilter !== 'all'
	);

	let filteredStudents = $derived.by(() => {
		const query = search.trim().toLowerCase();
		return sortStudents(
			scopedStudents.filter((student) => {
				const section = student.section || 'None';
				if (classFilter !== 'all' && student.class !== classFilter) return false;
				if (sectionFilter !== 'all' && section !== sectionFilter) return false;
				if (!query) return true;
				return [
					student.name,
					student.admissionNo,
					student.motherName,
					student.fatherName,
					student.class,
					section
				].some((field) =>
					String(field ?? '')
						.toLowerCase()
						.includes(query)
				);
			})
		);
	});

	let classCount = $derived(availableClasses.length);
	let sectionCount = $derived(availableSections.filter((sec) => sec !== 'None').length);
</script>

<svelte:head>
	<title>Students · Result Manager</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} />

<div class="relative overflow-hidden px-4 py-8 sm:px-6 lg:py-10">
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-fuchsia-500/15 blur-3xl"
	></div>

	<div class="relative mx-auto max-w-7xl">
		<header class="mb-8 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
			<div>
				<p class="mb-1.5 text-xs font-semibold tracking-[0.2em] text-fuchsia-400 uppercase">
					Directory
				</p>
				<h1
					class="bg-linear-to-r from-white via-indigo-100 to-fuchsia-200 bg-clip-text text-3xl font-bold tracking-tight text-transparent sm:text-4xl"
				>
					Students
				</h1>
				<p class="mt-1.5 text-sm text-slate-400">
					{isAdmin
						? 'All registered students, with quick search and filters.'
						: 'Students from your assigned classes, with quick search and filters.'}
				</p>
			</div>
			<div class="flex flex-wrap items-center gap-2.5">
				<a href={resolve('/results/bulk')} class={secondaryButton}>
					<svg
						class="h-4 w-4"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="1.7"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M6 2.5h8l3.5 3.5v11.5H6z" />
						<path d="M14 2.5V6h3.5M8.5 11h3M8.5 14h3" />
					</svg>
					Bulk Print Class
				</a>
				<a href={resolve('/students/register')} class={primaryButton}>
					<svg
						class="h-4 w-4"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="M10 4v12M4 10h12" />
					</svg>
					Add Student
				</a>
			</div>
		</header>

		<section
			class="mb-6 grid grid-cols-2 divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 backdrop-blur-xl lg:grid-cols-4 lg:divide-x lg:divide-y-0"
		>
			<div class="flex items-center gap-3.5 px-5 py-4">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-300"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<circle cx="10" cy="6.5" r="3" />
						<path d="M4 16.5c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5" />
					</svg>
				</div>
				<div>
					<p class="text-[11px] font-medium tracking-wider text-slate-400 uppercase">Total</p>
					<p class="text-xl font-bold text-white">{scopedStudents.length}</p>
				</div>
			</div>

			<div class="flex items-center gap-3.5 px-5 py-4">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-fuchsia-500/15 text-fuchsia-300"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M3 7.5 10 4l7 3.5-7 3.5-7-3.5Z" />
						<path d="M6 9.5v4c2.5 1.5 5.5 1.5 8 0v-4" />
					</svg>
				</div>
				<div>
					<p class="text-[11px] font-medium tracking-wider text-slate-400 uppercase">Classes</p>
					<p class="text-xl font-bold text-white">{classCount}</p>
				</div>
			</div>

			<div class="flex items-center gap-3.5 px-5 py-4">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<rect x="3" y="4" width="14" height="12" rx="2" />
						<path d="M8 4v12M3 10h14" />
					</svg>
				</div>
				<div>
					<p class="text-[11px] font-medium tracking-wider text-slate-400 uppercase">Sections</p>
					<p class="text-xl font-bold text-white">{sectionCount}</p>
				</div>
			</div>

			<div class="flex items-center gap-3.5 px-5 py-4">
				<div
					class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<circle cx="10" cy="10" r="7" />
						<path d="m7 10 2 2 4-4" />
					</svg>
				</div>
				<div>
					<p class="text-[11px] font-medium tracking-wider text-slate-400 uppercase">Showing</p>
					<p class="text-xl font-bold text-white">{filteredStudents.length}</p>
				</div>
			</div>
		</section>

		<section
			class="mb-6 rounded-2xl border border-white/10 bg-slate-900/70 p-5 shadow-xl shadow-black/20 backdrop-blur-xl"
		>
			<div class="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
				<div class="md:col-span-6">
					<label
						for="search"
						class="mb-2 block text-xs font-medium tracking-wider text-slate-400 uppercase"
					>
						Search students
					</label>
					<div class="relative">
						<svg
							class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
							viewBox="0 0 20 20"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
							aria-hidden="true"
						>
							<circle cx="9" cy="9" r="6" />
							<path d="m13.5 13.5 4 4" />
						</svg>
						<input
							id="search"
							type="search"
							bind:value={search}
							placeholder="Name, admission no, parent..."
							class="{fieldClass} pl-10"
						/>
					</div>
				</div>

				<div class="md:col-span-3">
					<label
						for="class-filter"
						class="mb-2 block text-xs font-medium tracking-wider text-slate-400 uppercase"
					>
						Class
					</label>
					<select id="class-filter" bind:value={classFilter} class={fieldClass}>
						<option value="all">All Classes</option>
						{#each classFilterOptions as key (key)}
							<option value={key}>{key}</option>
						{/each}
					</select>
				</div>

				<div class="md:col-span-3">
					<label
						for="section-filter"
						class="mb-2 block text-xs font-medium tracking-wider text-slate-400 uppercase"
					>
						Section
					</label>
					<select id="section-filter" bind:value={sectionFilter} class={fieldClass}>
						<option value="all">All Sections</option>
						{#each sectionFilterOptions as sec (sec)}
							<option value={sec}>{sec === 'None' ? 'None' : `Section ${sec}`}</option>
						{/each}
					</select>
				</div>
			</div>

			<div
				class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 text-xs text-slate-400"
			>
				<p>
					Showing <span class="font-semibold text-slate-200">{filteredStudents.length}</span> of
					{scopedStudents.length} students
				</p>
				{#if hasFilters}
					<button type="button" onclick={clearFilters} class={secondaryButton}>
						<svg
							class="h-3.5 w-3.5"
							viewBox="0 0 20 20"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							aria-hidden="true"
						>
							<path d="M5 5l10 10M15 5 5 15" />
						</svg>
						Clear filters
					</button>
				{/if}
			</div>
		</section>

		{#if actionError}
			<div
				role="alert"
				class="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-3.5 text-sm text-rose-200"
			>
				<span class="break-words">{actionError}</span>
				<button
					type="button"
					onclick={() => (actionError = '')}
					class="shrink-0 text-xs font-medium text-rose-200/80 transition hover:text-white"
				>
					Dismiss
				</button>
			</div>
		{/if}

		{#if loading || roleLoading}
			<div role="status" class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
				{#each skeletonIds as id (id)}
					<div class="animate-pulse rounded-2xl border border-white/10 bg-slate-900/60 p-5">
						<div class="flex items-center gap-3.5">
							<div class="size-12 rounded-xl bg-slate-800"></div>
							<div class="flex-1 space-y-2">
								<div class="h-4 w-2/3 rounded bg-slate-800"></div>
								<div class="h-3 w-1/3 rounded bg-slate-800"></div>
							</div>
						</div>
						<div class="mt-5 flex gap-2">
							<div class="h-6 w-20 rounded-lg bg-slate-800"></div>
							<div class="h-6 w-24 rounded-lg bg-slate-800"></div>
						</div>
						<div class="mt-5 grid grid-cols-2 gap-3">
							{#each [0, 1, 2, 3] as cell (cell)}
								<div class="h-14 rounded-xl bg-slate-800/70"></div>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		{:else if error}
			<div
				role="alert"
				class="flex flex-col items-start gap-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-6 text-rose-200 sm:flex-row sm:items-center sm:justify-between"
			>
				<div>
					<p class="font-semibold">Could not load students</p>
					<p class="mt-1 text-sm break-words text-rose-200/80">{error}</p>
				</div>
				<button
					type="button"
					onclick={() => loadStudents(assignedClasses, ++loadToken)}
					class={secondaryButton}
				>
					Try again
				</button>
			</div>
		{:else if filteredStudents.length === 0}
			<div
				role="status"
				class="rounded-2xl border border-white/10 bg-slate-900/70 px-6 py-16 text-center backdrop-blur-xl"
			>
				<div
					class="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white/5 text-fuchsia-300"
				>
					<svg
						class="h-7 w-7"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="1.6"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<circle cx="11" cy="11" r="7" />
						<path d="m20 20-3.5-3.5" />
					</svg>
				</div>
				<h2 class="mt-4 text-lg font-semibold text-white">
					{hasFilters ? 'No matching students' : 'No students yet'}
				</h2>
				<p class="mt-1 text-sm text-slate-400">
					{hasFilters
						? 'Try a different search or clear your filters.'
						: isAdmin
							? 'Register your first student to see them here.'
							: assignedClasses && assignedClasses.length > 0
								? 'No students are registered in your assigned classes yet.'
								: 'No classes are assigned to your account yet.'}
				</p>
				{#if hasFilters}
					<button type="button" onclick={clearFilters} class="{primaryButton} mt-5">
						Clear filters
					</button>
				{:else}
					<a href={resolve('/students/register')} class="{primaryButton} mt-5">Add Student</a>
				{/if}
			</div>
		{:else}
			<section class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
				{#each filteredStudents as student (student.id)}
					<article
						class="group relative flex h-full flex-col rounded-2xl border p-5 backdrop-blur-xl transition duration-200 hover:bg-slate-900/90 hover:shadow-xl {isIncomplete(
							student
						)
							? 'border-amber-400/30 bg-amber-950/20 hover:border-amber-400/50 hover:shadow-amber-950/20'
							: 'border-white/10 bg-slate-900/70 hover:border-violet-400/40 hover:shadow-violet-950/30'}"
					>
						<a
							href={resolve(`/students/${student.id}/result`)}
							aria-label="View result for {student.name || 'student'}"
							class="absolute inset-0 z-10 rounded-2xl focus:ring-2 focus:ring-fuchsia-400/60 focus:outline-none"
						></a>
						<div class="flex items-start gap-3.5">
							<div
								class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-linear-to-br {(
									sectionTheme[student.section || 'None'] ?? sectionTheme.None
								).avatar} text-base font-bold text-white shadow-lg ring-1 ring-white/15"
							>
								{initials(student.name)}
							</div>
							<div class="min-w-0 flex-1">
								<h2 class="truncate text-base font-semibold text-white">
									{student.name || 'Unnamed student'}
								</h2>
								<p class="mt-0.5 text-xs text-slate-400">
									Admission No. <span class="font-medium text-slate-200">
										{student.admissionNo ?? '—'}
									</span>
								</p>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								{#if isIncomplete(student)}
									<span
										class="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[10px] font-semibold tracking-wider text-amber-200 uppercase"
									>
										Incomplete
									</span>
								{/if}
								<span
									class="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300"
								>
									{student.class || '—'}
								</span>
							</div>
						</div>

						<div class="mt-4 flex items-center gap-2">
							<span
								class="rounded-full border border-indigo-400/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-200"
							>
								Class {student.class || '—'}
							</span>
							<span
								class="rounded-full border px-2.5 py-1 text-xs font-medium {(
									sectionTheme[student.section || 'None'] ?? sectionTheme.None
								).pill}"
							>
								Section {student.section || 'None'}
							</span>
						</div>

						<dl class="mt-5 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
							<div class="rounded-xl bg-slate-800/40 px-3 py-2.5">
								<dt class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
									Date of Birth
								</dt>
								<dd class="mt-1 truncate text-sm font-medium text-slate-100">
									{formatDob(student.dob)}
								</dd>
							</div>
							<div class="rounded-xl bg-slate-800/40 px-3 py-2.5">
								<dt class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
									Mother
								</dt>
								<dd
									class="mt-1 truncate text-sm font-medium text-slate-100"
									title={student.motherName || ''}
								>
									{student.motherName || '—'}
								</dd>
							</div>
							<div class="rounded-xl bg-slate-800/40 px-3 py-2.5">
								<dt class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
									Father
								</dt>
								<dd
									class="mt-1 truncate text-sm font-medium text-slate-100"
									title={student.fatherName || ''}
								>
									{student.fatherName || '—'}
								</dd>
							</div>
							<div class="rounded-xl bg-slate-800/40 px-3 py-2.5">
								<dt class="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
									Added
								</dt>
								<dd class="mt-1 truncate text-sm font-medium text-slate-100">
									{formatCreatedAt(student.createdAt)}
								</dd>
							</div>
						</dl>

						<div
							class="relative z-20 mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-white/10 pt-4"
						>
							<span
								class="mr-auto inline-flex items-center gap-1 text-[11px] font-medium text-fuchsia-300/80 transition group-hover:text-fuchsia-200"
							>
								View Result
								<svg
									class="h-3.5 w-3.5 transition group-hover:translate-x-0.5"
									viewBox="0 0 20 20"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M4 10h12m-4-4 4 4-4 4" />
								</svg>
							</span>
							<a href={resolve(`/students/${student.id}`)} class={secondaryButton}>Enter Marks</a>
							<button type="button" onclick={() => openEdit(student)} class={secondaryButton}>
								<svg
									class="h-3.5 w-3.5"
									viewBox="0 0 20 20"
									fill="none"
									stroke="currentColor"
									stroke-width="1.7"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="M13.5 3.5 16.5 6.5 7 16H4v-3l9.5-9.5Z" />
								</svg>
								Edit
							</button>
							{#if isAdmin}
								<button type="button" onclick={() => openDelete(student)} class={deleteButton}>
									<svg
										class="h-3.5 w-3.5"
										viewBox="0 0 20 20"
										fill="none"
										stroke="currentColor"
										stroke-width="1.7"
										stroke-linecap="round"
										stroke-linejoin="round"
										aria-hidden="true"
									>
										<path d="M4 6h12M8 6V4.5h4V6M6 6l.5 10h7L14 6" />
									</svg>
									Delete
								</button>
							{/if}
						</div>
					</article>
				{/each}
			</section>
		{/if}
	</div>
</div>

{#if editingStudent}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			aria-label="Close edit dialog"
			onclick={closeEdit}
			class="absolute inset-0 cursor-default bg-slate-950/80 backdrop-blur-sm"
		></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="edit-student-title"
			class="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl shadow-black/50"
		>
			<div class="mb-5 flex items-center justify-between gap-4">
				<div>
					<h2 id="edit-student-title" class="text-lg font-semibold text-white">Edit Student</h2>
					<p class="mt-0.5 text-xs text-slate-400">Update the details for this student.</p>
				</div>
				<button
					type="button"
					onclick={closeEdit}
					aria-label="Close"
					class="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
				>
					<svg
						class="h-5 w-5"
						viewBox="0 0 20 20"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="M5 5l10 10M15 5 5 15" />
					</svg>
				</button>
			</div>

			<form onsubmit={saveEdit}>
				<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
					<div class="sm:col-span-2">
						<label
							for="edit-name"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Name
						</label>
						<input
							id="edit-name"
							type="text"
							bind:value={editForm.name}
							class={fieldClass}
							required
						/>
					</div>
					<div>
						<label
							for="edit-admission"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Admission No.
						</label>
						<input
							id="edit-admission"
							type="number"
							min="1"
							bind:value={editForm.admissionNo}
							class={fieldClass}
						/>
					</div>
					<div>
						<label
							for="edit-dob"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Date of Birth
						</label>
						<input id="edit-dob" type="date" bind:value={editForm.dob} class={fieldClass} />
					</div>
					<div>
						<label
							for="edit-class"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Class
						</label>
						<select id="edit-class" bind:value={editForm.class} class={fieldClass} required>
							<option value="" disabled>Select Class</option>
							{#each editClassOptions as key (key)}
								<option value={key}>{key}</option>
							{/each}
						</select>
					</div>
					<div>
						<label
							for="edit-section"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Section
						</label>
						<select id="edit-section" bind:value={editForm.section} class={fieldClass}>
							<option value="None">None</option>
							{#each SECTIONS as sec (sec)}
								<option value={sec}>{sec}</option>
							{/each}
						</select>
					</div>
					<div>
						<label
							for="edit-mother"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Mother's Name
						</label>
						<input
							id="edit-mother"
							type="text"
							bind:value={editForm.motherName}
							class={fieldClass}
						/>
					</div>
					<div>
						<label
							for="edit-father"
							class="mb-1.5 block text-xs font-medium tracking-wider text-slate-400 uppercase"
						>
							Father's Name
						</label>
						<input
							id="edit-father"
							type="text"
							bind:value={editForm.fatherName}
							class={fieldClass}
						/>
					</div>
				</div>

				<div class="mt-6 flex items-center justify-end gap-2.5">
					<button type="button" onclick={closeEdit} class={secondaryButton} disabled={savingEdit}>
						Cancel
					</button>
					<button type="submit" class={primaryButton} disabled={savingEdit}>
						{savingEdit ? 'Saving...' : 'Save Changes'}
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}

{#if deletingStudent}
	<div class="fixed inset-0 z-50 flex items-center justify-center p-4">
		<button
			type="button"
			aria-label="Close delete dialog"
			onclick={closeDelete}
			class="absolute inset-0 cursor-default bg-slate-950/80 backdrop-blur-sm"
		></button>
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="delete-student-title"
			class="relative w-full max-w-md rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl shadow-black/50"
		>
			<div
				class="flex size-11 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/10 text-rose-300"
			>
				<svg
					class="h-5 w-5"
					viewBox="0 0 20 20"
					fill="none"
					stroke="currentColor"
					stroke-width="1.7"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M4 6h12M8 6V4.5h4V6M6 6l.5 10h7L14 6" />
				</svg>
			</div>
			<h2 id="delete-student-title" class="mt-4 text-lg font-semibold text-white">
				Delete student?
			</h2>
			<p class="mt-1.5 text-sm text-slate-400">
				Are you sure you want to remove <span class="font-medium text-slate-100">
					{deletingStudent.name}
				</span>? This cannot be undone.
			</p>
			<div class="mt-6 flex items-center justify-end gap-2.5">
				<button type="button" onclick={closeDelete} class={secondaryButton} disabled={deleting}>
					Cancel
				</button>
				<button
					type="button"
					onclick={confirmDelete}
					class="inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-rose-600 to-red-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-900/30 transition hover:from-rose-500 hover:to-red-500 focus:ring-2 focus:ring-rose-400/50 focus:outline-none active:scale-[0.98] disabled:opacity-50"
					disabled={deleting}
				>
					{deleting ? 'Deleting...' : 'Delete Student'}
				</button>
			</div>
		</div>
	</div>
{/if}
