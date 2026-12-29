export const NURSERY = {
	scholastic: {
		terms: ['HALFYR', 'II_TERM', 'ANN'],
		subjects: ['ENG', 'HIN', 'MATHS'],
		exams: {
			WRITT: {
				terms: ['HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 30
			},
			HW: {
				terms: ['HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 10
			},
			CN: {
				terms: ['HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 10
			}
		}
	},

	coScholastic: {
		terms: ['HALFYR', 'II_TERM', 'ANN'],
		subjects: [
			'ENG_ORAL',
			'ENG_RHY_CONV',
			'HIN_ORAL',
			'HIN_RHY_CONV',
			'MATH_ORAL',
			'CLASS_PER',
			'WELL_DRESS',
			'DRAW',
			'PT',
			'WS_ACT'
		],
		// On report cards Worksheet Activity is graded in Half Yearly and Annual only.
		subjectTerms: {
			WS_ACT: ['HALFYR', 'ANN']
		}
	}
};

export const LKG = {
	scholastic: {
		terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
		subjects: ['ENG', 'HIN', 'MATHS'],
		exams: {
			WRITT: {
				terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 30
			},
			HW: {
				terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 10
			},
			CN: {
				terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 10
			}
		}
	},

	coScholastic: {
		terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
		subjects: [
			'ENG_ORAL',
			'ENG_RHY_CONV',
			'HIN_ORAL',
			'HIN_RHY_CONV',
			'MATH_ORAL',
			'CLASS_PER',
			'WELL_DRESS',
			'DRAW',
			'PT',
			'WS_ACT'
		],
		subjectTerms: {
			WS_ACT: ['HALFYR', 'ANN']
		}
	}
};

export const UKG = {
	scholastic: {
		terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
		subjects: ['ENG', 'HIN', 'MATHS', 'GS'],
		exams: {
			WRITT: {
				terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
				maxMarks: 50
			},
			HW: {
				terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
				maxMarks: { default: 10, ANN: 20 }
			},
			CN: {
				terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
				maxMarks: { default: 10, ANN: 20 }
			}
		}
	},

	coScholastic: {
		terms: ['I_TERM', 'HALFYR', 'II_TERM', 'ANN'],
		subjects: [
			'ENG_ORAL',
			'ENG_RHY_CONV',
			'HIN_ORAL',
			'HIN_RHY_CONV',
			'MATH_ORAL',
			'GS_ORAL',
			'CLASS_PER',
			'WELL_DRESS',
			'DRAW',
			'PT',
			'WS_ACT'
		],
		subjectTerms: {
			WS_ACT: ['HALFYR', 'ANN']
		}
	}
};

export const I = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: ['ENG_LIT', 'ENG_LANG', 'HIN', 'MATHS', 'EVS', 'COMP', 'GK', 'DRAW', 'PT'],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 20
		},
		ORAL: {
			terms: ['I_TERM', 'II_TERM'],
			maxMarks: 20
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 60
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 20
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 60
		}
	}
};

export const II = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: ['ENG_LIT', 'ENG_LANG', 'HIN', 'MATHS', 'EVS', 'COMP', 'GK', 'DRAW', 'PT'],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 20
		},
		ORAL: {
			terms: ['I_TERM', 'II_TERM'],
			maxMarks: 20
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 60
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 20
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 60
		}
	}
};

export const III = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: ['ENG_LIT', 'ENG_LANG', 'HIN', 'MATHS', 'EVS', 'SS', 'COMP', 'GK', 'DRAW', 'PT'],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 30
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 70
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 30
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 70
		}
	}
};

export const IV = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: ['ENG_LIT', 'ENG_LANG', 'HIN', 'MATHS', 'EVS', 'SS', 'COMP', 'GK', 'DRAW', 'PT'],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 30
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 70
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 30
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 70
		}
	}
};

export const V = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: [
		'ENG_LIT',
		'ENG_LANG',
		'HIN',
		'SANS',
		'MATHS',
		'SS',
		'EVS',
		'COMP',
		'GK',
		'DRAW',
		'PT'
	],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 30
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 70
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 30
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 70
		}
	}
};

export const VI = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: [
		'ENG_LIT',
		'ENG_LANG',
		'HIN',
		'SANS',
		'MATHS',
		'SCI',
		'SS',
		'COMP',
		'GK',
		'DRAW',
		'PT'
	],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 30
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 70
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 30
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 70
		}
	}
};

export const VII = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: [
		'ENG_LIT',
		'ENG_LANG',
		'HIN',
		'SANS',
		'MATHS',
		'SCI',
		'SS',
		'COMP',
		'GK',
		'DRAW',
		'PT'
	],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 30
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 70
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 30
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 70
		}
	}
};

export const VIII = {
	terms: ['I_TERM', 'II_TERM'],
	subjects: [
		'ENG_LIT',
		'ENG_LANG',
		'HIN',
		'SANS',
		'MATHS',
		'SCI',
		'SS',
		'COMP',
		'GK',
		'DRAW',
		'PT'
	],

	exams: {
		UT1: {
			terms: ['I_TERM'],
			maxMarks: 30
		},
		HALFYREX: {
			terms: ['I_TERM'],
			maxMarks: 70
		},
		UT2: {
			terms: ['II_TERM'],
			maxMarks: 30
		},
		ANNEX: {
			terms: ['II_TERM'],
			maxMarks: 70
		}
	}
};

export const CLASS_RESULT_CONFIG = {
	NURSERY,
	LKG,
	UKG,
	I,
	II,
	III,
	IV,
	V,
	VI,
	VII,
	VIII
};
