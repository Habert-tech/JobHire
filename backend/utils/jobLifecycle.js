const PUBLICATION_STATUSES = Object.freeze([
    'draft',
    'pending',
    'published',
    'closed',
    'expired',
    'rejected'
]);

function legacyPublicationStatus(job) {
    if (job?.status === 'verified') {
        return 'published';
    }
    return PUBLICATION_STATUSES.includes(job?.status) ? job.status : 'pending';
}

function getPublicationStatus(job) {
    return PUBLICATION_STATUSES.includes(job?.publicationStatus)
        ? job.publicationStatus
        : legacyPublicationStatus(job);
}

function getVerificationStatus(job) {
    if (['pending', 'verified', 'rejected'].includes(job?.verificationStatus)) {
        return job.verificationStatus;
    }
    if (job?.status === 'verified') {
        return 'verified';
    }
    if (job?.status === 'rejected') {
        return 'rejected';
    }
    return 'pending';
}

function toLegacyJobStatus(publicationStatus, verificationStatus) {
    if (publicationStatus === 'published') {
        return verificationStatus === 'verified' ? 'verified' : 'pending';
    }
    return publicationStatus || 'pending';
}

function isPublicJob(job, now = new Date()) {
    const deadline = job?.applicationDeadline ? new Date(job.applicationDeadline) : null;
    if (deadline && !Number.isNaN(deadline.getTime()) && deadline < now) {
        return false;
    }

    const publicationStatus = getPublicationStatus(job);
    if (publicationStatus !== 'published') {
        return false;
    }

    const verificationStatus = getVerificationStatus(job);
    if (verificationStatus !== 'verified') {
        return false;
    }

    const organization = job?.organization;
    return !organization || organization.verificationStatus === 'verified';
}

module.exports = {
    PUBLICATION_STATUSES,
    getPublicationStatus,
    getVerificationStatus,
    toLegacyJobStatus,
    isPublicJob
};
