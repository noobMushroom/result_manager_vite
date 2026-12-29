<script>
	import { CLASS_KEYS, SECTIONS, sortClassKeys } from '#lib/utils/grade.js';
	import { addStudent } from '#lib/firebase/students.js';
	import { authLoading, currentUser } from '#lib/firebase/auth_store.js';
	import { getAssignedClasses, getCurrentUserProfile, isAdminRole } from '#lib/firebase/users.js';

	const labelClass = 'mb-2 block text-xs font-medium uppercase tracking-wider text-slate-300';
	const fieldClass =
		'w-full rounded-xl border border-slate-700/80 bg-slate-800/60 px-4 py-3 text-sm text-slate-100 placeholder:text-slate-500 shadow-inner shadow-black/20 outline-none transition duration-200 focus:border-fuchsia-400/70 focus:bg-slate-800 focus:ring-2 focus:ring-fuchsia-500/25';

	let submitted = $state(null);
	let saving = $state(false);
	let error = $state('');
	let isAdmin = $state(false);
	let roleLoading = $state(true);
	let assignedClasses = $state([]);

	$effect(() => {
		if ($authLoading) return;
		const user = $currentUser;
		if (!user) {
			isAdmin = false;
			assignedClasses = [];
			roleLoading = false;
			return;
		}

		let active = true;
		roleLoading = true;
		getCurrentUserProfile(user)
			.then((profile) => {
				if (!active) return;
				isAdmin = isAdminRole(profile?.role);
				assignedClasses = isAdmin ? null : getAssignedClasses(profile);
				roleLoading = false;
			})
			.catch((err) => {
				console.error(err);
				if (!active) return;
				isAdmin = false;
				assignedClasses = [];
				roleLoading = false;
			});
		return () => {
			active = false;
		};
	});

	let classOptions = $derived(sortClassKeys(isAdmin ? CLASS_KEYS : (assignedClasses ?? [])));

	async function handleSubmit(event) {
		event.preventDefault();
		const form = event.currentTarget;
		const formData = new FormData(form);

		const student = {
			name: String(formData.get('student_name') ?? '').trim(),
			admissionNo: String(formData.get('adm_no') ?? '').trim(),
			motherName: String(formData.get('mother_name') ?? '').trim(),
			fatherName: String(formData.get('father_name') ?? '').trim(),
			dob: String(formData.get('dob') ?? '').trim(),
			class: String(formData.get('classkey') ?? '').trim(),
			section: String(formData.get('sections') ?? '').trim() || 'None'
		};

		if (!isAdmin && !classOptions.includes(String(student.class ?? ''))) {
			error = 'You can only register students for your assigned classes.';
			return;
		}

		try {
			saving = true;
			error = '';
			await addStudent(student);
			submitted = student;

			form.reset();
		} catch (err) {
			console.error(err);
			error = err?.message || 'Failed to add student. Please try again.';
		} finally {
			saving = false;
		}
	}

	function handleReset(form) {
		form?.reset();
		submitted = null;
		error = '';
	}
</script>

<svelte:head>
	<title>Student Registration · Result Manager</title>
</svelte:head>

<div
	class="relative flex min-h-dvh items-center justify-center overflow-hidden bg-slate-950 px-4 py-10 sm:px-6"
>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full bg-indigo-600/25 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute top-1/4 -right-24 h-80 w-80 rounded-full bg-fuchsia-500/20 blur-3xl"
	></div>
	<div
		aria-hidden="true"
		class="pointer-events-none absolute -bottom-32 left-1/3 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl"
	></div>

	<div class="relative w-full max-w-2xl">
		<div
			class="overflow-hidden rounded-3xl border border-white/10 bg-slate-900/80 shadow-2xl shadow-indigo-950/60 backdrop-blur-xl [scheme:dark]"
		>
			<div class="h-1.5 w-full bg-linear-to-r from-indigo-500 via-fuchsia-500 to-cyan-400"></div>

			<div class="p-6 sm:p-10">
				<header class="mb-8 flex items-center gap-4">
					<div
						class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-lg shadow-fuchsia-500/25"
					>
						<svg
							class="h-6 w-6 text-white"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M22 10 12 5 2 10l10 5 10-5Z" />
							<path d="M6 12v5c3 2 9 2 12 0v-5" />
							<path d="M22 10v6" />
						</svg>
					</div>
					<div>
						<h1
							class="bg-linear-to-r from-white via-indigo-100 to-fuchsia-200 bg-clip-text text-2xl font-bold tracking-tight text-transparent sm:text-3xl"
						>
							Student Registration
						</h1>
					</div>
				</header>

				<form onsubmit={handleSubmit}>
					<div class="mb-5 flex items-center gap-3">
						<span
							class="h-2 w-2 rounded-full bg-linear-to-r from-indigo-400 to-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.8)]"
						></span>
						<h2 class="text-xs font-semibold tracking-[0.18em] text-slate-400 uppercase">
							Student Details
						</h2>
						<div class="h-px flex-1 bg-linear-to-r from-white/10 to-transparent"></div>
					</div>

					<div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
						<div class="sm:col-span-2">
							<label for="student_name" class={labelClass}>Name</label>
							<input
								id="student_name"
								name="student_name"
								type="text"
								placeholder="Enter student's full name"
								autocomplete="name"
								class={fieldClass}
								required
							/>
						</div>

						<div>
							<label for="dob" class={labelClass}>Date of Birth</label>
							<input id="dob" name="dob" type="date" autocomplete="bday" class={fieldClass} />
						</div>

						<div>
							<label for="adm_no" class={labelClass}>Admission Number</label>
							<input
								id="adm_no"
								name="adm_no"
								type="number"
								min="1"
								placeholder="e.g. 1042"
								class={fieldClass}
							/>
						</div>

						<div>
							<label for="classkey" class={labelClass}>Class</label>
							<div class="relative">
								<select
									id="classkey"
									name="classkey"
									class="{fieldClass} appearance-none pr-10"
									required
									disabled={roleLoading || (!isAdmin && classOptions.length === 0)}
								>
									<option value="" disabled>
										{roleLoading ? 'Loading classes...' : 'Select Class'}
									</option>
									{#each classOptions as key (key)}
										<option value={key}>{key}</option>
									{/each}
								</select>
								<svg
									class="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
									viewBox="0 0 20 20"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="m5 7.5 5 5 5-5" />
								</svg>
							</div>
						</div>

						<div>
							<label for="sections" class={labelClass}>Section</label>
							<div class="relative">
								<select id="sections" name="sections" class="{fieldClass} appearance-none pr-10">
									<option value="">None</option>
									{#each SECTIONS as sec (sec)}
										<option value={sec}>{sec}</option>
									{/each}
								</select>
								<svg
									class="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
									viewBox="0 0 20 20"
									fill="none"
									stroke="currentColor"
									stroke-width="1.8"
									stroke-linecap="round"
									stroke-linejoin="round"
									aria-hidden="true"
								>
									<path d="m5 7.5 5 5 5-5" />
								</svg>
							</div>
						</div>
					</div>

					<div class="mt-8 mb-5 flex items-center gap-3">
						<span
							class="h-2 w-2 rounded-full bg-linear-to-r from-fuchsia-400 to-violet-400 shadow-[0_0_10px_rgba(232,121,249,0.8)]"
						></span>
						<h2 class="text-xs font-semibold tracking-[0.18em] text-slate-400 uppercase">
							Parent / Guardian Details
						</h2>
						<div class="h-px flex-1 bg-linear-to-r from-white/10 to-transparent"></div>
					</div>

					<div class="grid grid-cols-1 gap-5 sm:grid-cols-2">
						<div>
							<label for="mother_name" class={labelClass}>Mother's Name</label>
							<input
								id="mother_name"
								name="mother_name"
								type="text"
								placeholder="Enter mother's name"
								class={fieldClass}
							/>
						</div>

						<div>
							<label for="father_name" class={labelClass}>Father's Name</label>
							<input
								id="father_name"
								name="father_name"
								type="text"
								placeholder="Enter father's name"
								class={fieldClass}
							/>
						</div>
					</div>

					{#if error}
						<div
							role="alert"
							class="mt-7 flex items-start gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3.5 text-sm text-rose-200"
						>
							<svg
								class="mt-0.5 h-5 w-5 shrink-0 text-rose-400"
								viewBox="0 0 20 20"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<circle cx="10" cy="10" r="8" />
								<path d="M10 6v4" />
								<path d="M10 13.5h.01" />
							</svg>
							<div>
								<p class="font-semibold">Could not add student</p>
								<p class="break-words text-rose-200/80">{error}</p>
							</div>
						</div>
					{/if}

					{#if !roleLoading && !isAdmin && classOptions.length === 0}
						<div
							role="status"
							class="mt-7 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-4 py-3.5 text-sm text-amber-200"
						>
							No classes are assigned to your account. Contact Deepak Chandra at
							<a
								href="mailto:chandradeepak017@gmail.com"
								class="font-medium underline decoration-amber-300/50 underline-offset-4"
							>
								chandradeepak017@gmail.com
							</a>
							to get your role/classes.
						</div>
					{/if}

					{#if submitted}
						<div
							role="status"
							class="mt-7 flex items-start gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3.5 text-sm text-emerald-200"
						>
							<svg
								class="mt-0.5 h-5 w-5 shrink-0 text-emerald-400"
								viewBox="0 0 20 20"
								fill="none"
								stroke="currentColor"
								stroke-width="1.8"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<circle cx="10" cy="10" r="8" />
								<path d="m6.5 10 2.5 2.5 4.5-5" />
							</svg>
							<div>
								<p class="font-semibold">Registration submitted</p>
								<p class="text-emerald-200/80">
									{submitted.name} · DOB {submitted.dob} · Class {submitted.class} · Section {submitted.section ||
										'None'}
								</p>
							</div>
						</div>
					{/if}

					<div class="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
						<button
							type="button"
							onclick={(event) => handleReset(event.currentTarget.form)}
							class="rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-medium text-slate-300 transition duration-200 hover:border-white/30 hover:bg-white/10 hover:text-white focus:ring-2 focus:ring-white/20 focus:outline-none active:scale-[0.98]"
						>
							Reset
						</button>
						<button
							type="submit"
							disabled={saving}
							class="group inline-flex items-center justify-center gap-2 rounded-xl bg-linear-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-8 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/30 transition duration-200 hover:from-indigo-500 hover:via-violet-500 hover:to-fuchsia-500 hover:shadow-violet-500/45 focus:ring-2 focus:ring-fuchsia-400/60 focus:ring-offset-2 focus:ring-offset-slate-900 focus:outline-none active:scale-[0.98]"
						>
							{saving ? 'Saving...' : 'Add Student'}
							<svg
								class="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5"
								viewBox="0 0 20 20"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<path d="M4 10h11m-4-4 4 4-4 4" />
							</svg>
						</button>
					</div>
				</form>
			</div>
		</div>
	</div>
</div>
