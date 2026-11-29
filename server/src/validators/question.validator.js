const { z } = require('zod');

/**
 * Schema for creating a question (Task 5, FR-09)
 */
const questionSchema = z.object({
  category: z
    .string({
      required_error: 'Category reference is required',
      invalid_type_error: 'Category must be a string',
    })
    .trim()
    .min(1, 'Category reference is required'),

  text: z
    .string({
      required_error: 'Question prompt text is required',
      invalid_type_error: 'Question text must be a string',
    })
    .trim()
    .min(1, 'Question prompt text is required')
    .max(500, 'Question prompt text cannot exceed 500 characters'),

  options: z
    .array(
      z
        .string({
          required_error: 'Option must be a string',
          invalid_type_error: 'Option must be a string',
        })
        .trim()
        .min(1, 'All 4 answer options must be non-empty strings')
        .max(200, 'Option cannot exceed 200 characters'),
      {
        required_error: 'Questions must have exactly 4 answer options',
        invalid_type_error: 'Options must be an array of strings',
      }
    )
    .length(4, 'Questions must have exactly 4 answer options')
    .refine(
      (opts) => {
        const lower = opts.map((opt) => opt.trim().toLowerCase());
        return new Set(lower).size === 4;
      },
      {
        message: 'Options must be unique. Duplicate answers are not permitted.',
      }
    ),

  correctIndex: z.preprocess(
    (val) => (val !== undefined && val !== null ? parseInt(val, 10) : NaN),
    z
      .number({
        required_error: 'correctIndex must be an integer between 0 and 3',
        invalid_type_error: 'correctIndex must be an integer between 0 and 3',
      })
      .int('correctIndex must be an integer between 0 and 3')
      .min(0, 'correctIndex must be an integer between 0 and 3')
      .max(3, 'correctIndex must be an integer between 0 and 3')
  ),

  difficulty: z
    .enum(['easy', 'medium', 'hard'], {
      invalid_type_error: 'difficulty must be one of: easy, medium, hard',
    })
    .default('medium'),

  timeLimit: z
    .preprocess(
      (val) => (val !== undefined && val !== null ? parseInt(val, 10) : 20),
      z.number().int().min(5).max(60).default(20)
    )
    .optional(),

  points: z
    .preprocess(
      (val) => (val !== undefined && val !== null ? parseInt(val, 10) : 100),
      z.number().int().min(10).max(1000).default(100)
    )
    .optional(),

  explanation: z
    .string({ invalid_type_error: 'Explanation must be a string' })
    .trim()
    .max(1000, 'Explanation cannot exceed 1000 characters')
    .optional()
    .nullable()
    .transform((val) => (val ? val.trim() : '')),

  isActive: z.boolean().default(true).optional(),
});

/**
 * Format Zod validation issues into clear field-level error messages
 */
const formatZodErrors = (zodError) => {
  const errors = {};
  for (const issue of zodError.issues) {
    const key = issue.path.join('.') || 'field';
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return errors;
};

module.exports = {
  questionSchema,
  formatZodErrors,
};
