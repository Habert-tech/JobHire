function getJobRequirements(title = '') {
    const role = String(title).trim().toLowerCase();

    let experienceLevel = 'junior';
    if (/\bvolunteer\b/.test(role)) {
        experienceLevel = 'entry';
    } else if (/\b(director|chief|executive)\b/.test(role)) {
        experienceLevel = 'executive';
    } else if (/\b(manager|supervisor|lead|senior)\b/.test(role)) {
        experienceLevel = 'senior';
    } else if (/\b(intern|graduate|junior|assistant|clerk|driver|guard|worker|attendant|housekeeper|representative|tutor|transcriptionist|mobilizer|operative)\b|data entry|support agent/.test(role)) {
        experienceLevel = 'entry';
    } else if (/\b(officer|engineer|developer|scientist|analyst|administrator|coordinator|designer|accountant|nurse|teacher|specialist|mechanic|electrician|technician|chef|social worker|researcher)\b/.test(role)) {
        experienceLevel = 'mid';
    }

    let educationLevel = 'certificate';
    if (/\bvolunteer\b/.test(role)) {
        educationLevel = 'secondary';
    } else if (/\b(director|chief|executive)\b/.test(role)) {
        educationLevel = 'masters';
    } else if (/\bintern\b|\bgraduate\b|\b(officer|manager|engineer|developer|analyst|scientist|administrator|coordinator|designer|accountant|specialist|researcher|social worker)\b/.test(role)) {
        educationLevel = 'bachelors';
    } else if (/\b(nurse|clinical officer|teacher|technician|mechanic|electrician|plumber|tailor|chef|commis|supervisor)\b|teaching assistant|nutrition assistant|ict support/.test(role)) {
        educationLevel = 'diploma';
    } else if (/\b(driver|guard|worker|attendant|housekeeper|representative|tutor|transcriptionist|mobilizer|operative|assistant|clerk)\b|data entry|support agent/.test(role)) {
        educationLevel = 'secondary';
    }

    return { experienceLevel, educationLevel };
}

module.exports = { getJobRequirements };
