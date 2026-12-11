export function normalizeRole(role) {
  const normalizedRole = typeof role === 'string' ? role.trim().toLowerCase() : '';
  if (normalizedRole === 'candidate' || normalizedRole === 'student') {
    return 'jobseeker';
  }
  if (normalizedRole === 'recruiter') {
    return 'employer';
  }
  return normalizedRole;
}

export function getRoleRedirect(role) {
  const normalizedRole = normalizeRole(role);
  if (normalizedRole === 'admin') {
    return '/admin';
  }
  if (normalizedRole === 'employer') {
    return '/dashboard';
  }
  if (normalizedRole === 'jobseeker') {
    return '/candidate/profile';
  }
  return '/jobs';
}
