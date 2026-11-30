export const EMPLOYMENT_TYPES = Object.freeze([
  Object.freeze({ value: 'full-time', label: 'Full-time' }),
  Object.freeze({ value: 'part-time', label: 'Part-time' }),
  Object.freeze({ value: 'contract', label: 'Contract' }),
  Object.freeze({ value: 'internship', label: 'Internship' }),
  Object.freeze({ value: 'freelance', label: 'Freelance' }),
  Object.freeze({ value: 'volunteer', label: 'Volunteer' }),
  Object.freeze({ value: 'temporary', label: 'Temporary' })
]);

export const EMPLOYMENT_TYPE_VALUES = Object.freeze(
  EMPLOYMENT_TYPES.map(({ value }) => value)
);

const EMPLOYMENT_TYPE_LABELS = Object.freeze(Object.fromEntries(
  EMPLOYMENT_TYPES.map(({ value, label }) => [value, label])
));

export function getEmploymentTypeLabel(type) {
  if (!type) {
    return '';
  }
  const value = String(type).trim();
  return EMPLOYMENT_TYPE_LABELS[value.toLowerCase()] || value;
}
