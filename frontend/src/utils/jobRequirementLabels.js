export const EXPERIENCE_LEVEL_LABELS = Object.freeze({
  any: 'Any experience level',
  entry: 'Entry level / 0-2 years',
  junior: '1-3 years',
  mid: '3-5 years',
  senior: '5+ years',
  lead: '7+ years',
  executive: '10+ years'
});

export const EDUCATION_LEVEL_LABELS = Object.freeze({
  any: 'No specific education requirement',
  none: 'No formal education required',
  primary: 'Primary education',
  secondary: 'High school diploma or equivalent',
  certificate: 'Certificate or equivalent',
  diploma: "Diploma / Bachelor's degree",
  bachelors: "Bachelor's degree or equivalent",
  masters: "Master's degree or equivalent",
  doctorate: 'Doctorate / PhD'
});

export function getExperienceLabel(level) {
  return EXPERIENCE_LEVEL_LABELS[level] || level || 'Not specified';
}

export function getEducationLabel(level) {
  return EDUCATION_LEVEL_LABELS[level] || level || 'Not specified';
}
