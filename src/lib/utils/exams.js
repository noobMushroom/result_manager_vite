export const TERMS = [
	{
		name: 'I TERM',
		id: 'I_TERM'
	},
	{
		name: 'II TERM',
		id: 'II_TERM'
	},
	{
		name: 'HALF YEARLY',
		id: 'HALFYR'
	},
	{
		name: 'ANNUAL',
		id: 'ANN'
	}
];

export const EXAM_TYPES = [
	{
		name: 'WRITTEN',
		id: 'WRITT'
	},
	{
		name: 'H.W',
		id: 'HW'
	},
	{
		name: 'C.N',
		id: 'CN'
	},
	{
		name: 'UNIT TEST I',
		id: 'UT1'
	},
	{
		name: 'ORAL',
		id: 'ORAL'
	},
	{
		name: 'HALF YEARLY EXAM',
		id: 'HALFYREX'
	},
	{
		name: 'UNIT TEST II',
		id: 'UT2'
	},
	{
		name: 'ANNUAL EXAM',
		id: 'ANNEX'
	}
];

export const SUBJECTS = {
	ENG_LIT: {
		name: 'ENGLISH LITERATURE',
		type: 'MARKS'
	},
	ENG: {
		name: 'ENGLISH',
		type: 'MARKS'
	},
	ENG_LANG: {
		name: 'ENGLISH LANGUAGE',
		type: 'MARKS'
	},
	HIN: {
		name: 'HINDI',
		type: 'MARKS'
	},
	MATHS: {
		name: 'MATHEMATICS',
		type: 'MARKS'
	},
	SCI: {
		name: 'SCIENCE',
		type: 'MARKS'
	},
	EVS: {
		name: 'EVS',
		type: 'MARKS'
	},
	COMP: {
		name: 'COMPUTER',
		type: 'MARKS'
	},
	SANS: {
		name: 'SANSKRIT',
		type: 'MARKS'
	},
	SS: {
		name: 'SOCIAL SCIENCE',
		type: 'MARKS'
	},
	GK: {
		name: 'G.K',
		type: 'MARKS'
	},
	GS: {
		name: 'G.S',
		type: 'MARKS'
	},
	ENG_ORAL: {
		name: 'ENGLISH ORAL',
		type: 'GRADE'
	},
	ENG_RHY_CONV: {
		name: 'ENG RHYMES/CONV',
		type: 'GRADE'
	},
	HIN_ORAL: {
		name: 'HINDI ORAL',
		type: 'GRADE'
	},
	HIN_RHY_CONV: {
		name: 'HINDI RHYMES/CONV',
		type: 'GRADE'
	},
	MATH_ORAL: {
		name: 'MATHS ORAL',
		type: 'GRADE'
	},
	GS_ORAL: {
		name: 'G.S ORAL',
		type: 'GRADE'
	},
	CLASS_PER: {
		name: 'CLASS PERFORMANCE',
		type: 'GRADE'
	},
	WELL_DRESS: {
		name: 'WELL DRESSUP',
		type: 'GRADE'
	},
	DRAW: {
		name: 'DRAWING',
		type: 'GRADE'
	},
	PT: {
		name: 'P.T',
		type: 'GRADE'
	},
	WS_ACT: {
		name: 'WORKSHEET ACTIVITY',
		type: 'GRADE'
	}
};

export const REPORT_FORMATS = {
	KG: {
		id: 'KG',
		sections: ['SCHOLASTIC', 'CO_SCHOLASTIC']
	},

	PRIMARY: {
		id: 'PRIMARY',
		sections: ['SCHOLASTIC', 'CO_SCHOLASTIC']
	}
};

export const COSCHOLASTIC = {
	PROFILE: {
		name: 'STUDENT PROFILE',
		fields: [
			'IS NEAT & TIDY',
			'IS HARDWORKING',
			'IS OBEDIENT AND TRUTHFUL',
			'ACCEPTS AND RESPECT SCHOOL AUTHORITIES',
			'COOPERATES'
		]
	},
	ACTIVITY: {
		name: 'ACHIEVEMENT IN ACTIVITY',
		fields: [
			'PHYSICAL EXERCISE',
			'FIELD EVENTS',
			'READ, BOOKS, MAGAZINES ETC',
			'KNOWLEDGE ABOUT CURRENT EVENTS',
			'PERFORMANCE IN CLASS',
			'UPHOLDS GOOD VALUE',
			'HANDICRAFT',
			'CREATIVITY AND IMAGINATION',
			'SOCIAL SERVICE & SUPW'
		]
	}
};

export const GRADES = ['A+', 'A', 'B+', 'B', 'C+', 'C', 'D', 'E'];

export const GRADE_SCALE = [
	{ min: 91, max: 100, grade: 'A+' },
	{ min: 81, max: 90, grade: 'A' },
	{ min: 71, max: 80, grade: 'B+' },
	{ min: 61, max: 70, grade: 'B' },
	{ min: 51, max: 60, grade: 'C+' },
	{ min: 41, max: 50, grade: 'C' },
	{ min: 33, max: 40, grade: 'D' },
	{ min: 0, max: 32, grade: 'E' }
];

// Status codes written inside report card cells (ML is printed on the cards for medical leave).
export const ENTRY_STATUS = [
	{ id: 'NORMAL', name: 'Marks', short: '' },
	{ id: 'MEDICAL', name: 'Medical', short: 'ML' },
	{ id: 'ABSENT', name: 'Absent', short: 'AB' }
];
