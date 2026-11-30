import { JOB_STATUSES } from './statusHelpers';
import { EMPLOYMENT_TYPE_VALUES } from './employmentTypes';
const WORK_MODES = ['on-site', 'remote', 'hybrid'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REQUIRED_JOB_FIELDS = {
  title: 'Job title',
  company: 'Company',
  location: 'Location',
  description: 'Description'
};

function isBlank(value) {
  return typeof value !== 'string' || value.trim() === '';
}

function validateEmail(email, errors) {
  if (isBlank(email)) {
    errors.email = 'Email is required.';
  } else if (!EMAIL_PATTERN.test(email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
}

export function validateLoginForm(data = {}) {
  const { email, password } = data && typeof data === 'object' ? data : {};
  const errors = {};

  validateEmail(email, errors);
  if (typeof password !== 'string' || password.trim() === '') {
    errors.password = 'Password is required.';
  }

  return errors;
}

export function validateRegisterForm(data = {}) {
  const { name, email, password } = data && typeof data === 'object' ? data : {};
  const errors = {};

  if (isBlank(name)) {
    errors.name = 'Name is required.';
  }
  validateEmail(email, errors);
  if (typeof password !== 'string' || password.trim() === '') {
    errors.password = 'Password is required.';
  }

  return errors;
}

export function validateJobForm(data = {}) {
  const values = data && typeof data === 'object' ? data : {};
  const errors = {};

  for (const [field, label] of Object.entries(REQUIRED_JOB_FIELDS)) {
    if (isBlank(values[field])) {
      errors[field] = `${label} is required.`;
    }
  }

  if (
    values.publicationStatus !== undefined &&
    values.publicationStatus !== null &&
    values.publicationStatus !== '' &&
    !JOB_STATUSES.includes(
      typeof values.publicationStatus === 'string'
        ? values.publicationStatus.trim()
        : values.publicationStatus
    )
  ) {
    errors.publicationStatus = 'Select a valid publication status.';
  }

  if (values.employmentType && !EMPLOYMENT_TYPE_VALUES.includes(values.employmentType)) {
    errors.employmentType = 'Select a valid employment type.';
  }
  if (values.workMode && !WORK_MODES.includes(values.workMode)) {
    errors.workMode = 'Select a valid work mode.';
  }
  if (values.currency && !/^[a-z]{3}$/i.test(values.currency.trim())) {
    errors.currency = 'Use a three-letter currency code, such as KES or USD.';
  }
  const salaryMin = values.salaryMin === '' || values.salaryMin == null
    ? undefined
    : Number(values.salaryMin);
  const salaryMax = values.salaryMax === '' || values.salaryMax == null
    ? undefined
    : Number(values.salaryMax);
  if (salaryMin !== undefined && (!Number.isFinite(salaryMin) || salaryMin < 0)) {
    errors.salaryMin = 'Enter a valid non-negative salary.';
  }
  if (salaryMax !== undefined && (!Number.isFinite(salaryMax) || salaryMax < 0)) {
    errors.salaryMax = 'Enter a valid non-negative salary.';
  }
  if (
    salaryMin !== undefined
    && salaryMax !== undefined
    && Number.isFinite(salaryMin)
    && Number.isFinite(salaryMax)
    && salaryMax < salaryMin
  ) {
    errors.salaryMax = 'Maximum salary cannot be lower than minimum salary.';
  }

  if (values.applicationMethod === 'external') {
    if (isBlank(values.sourceName)) {
      errors.sourceName = 'External source is required.';
    }
    if (!isHttpUrl(values.applicationUrl)) {
      errors.applicationUrl = 'Enter a valid HTTP or HTTPS application URL.';
    }
    if (!isBlank(values.originalSourceUrl) && !isHttpUrl(values.originalSourceUrl)) {
      errors.originalSourceUrl = 'Enter a valid HTTP or HTTPS source URL.';
    }
  }

  if (
    values.workMode === 'remote'
    && values.remoteEligibilityScope === 'countries'
    && isBlank(values.remoteEligibilityCountries)
  ) {
    errors.remoteEligibilityCountries = 'List at least one eligible country.';
  }
  if (
    values.workMode === 'remote'
    && values.remoteEligibilityScope === 'regions'
    && isBlank(values.remoteEligibilityRegions)
  ) {
    errors.remoteEligibilityRegions = 'List at least one eligible region.';
  }

  return errors;
}

function isHttpUrl(value) {
  if (isBlank(value)) {
    return false;
  }
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
