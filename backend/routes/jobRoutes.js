const express = require('express');
const jobController = require('../controllers/jobController');
const Staff = require('../models/Staff');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const applicationController = require('../controllers/applicationController');
const candidateController = require('../controllers/candidateController');
const { uploadResume, validateResumeSignature } = require('../middleware/resumeUpload');

const router = express.Router();
const canManageJobs = authorizeRoles(Staff.ROLES.EMPLOYER, Staff.ROLES.ADMIN);
const candidateAccess = authorizeRoles(Staff.ROLES.JOBSEEKER, 'student');

router.get('/saved', protect, candidateAccess, candidateController.getSavedJobs);
router.post('/:id/apply', protect, candidateAccess, uploadResume, validateResumeSignature, applicationController.applyToJob);
router.post('/:id/save', protect, candidateAccess, candidateController.saveJob);
router.delete('/:id/save', protect, candidateAccess, candidateController.unsaveJob);
router.post('/:id/report', protect, jobController.reportJob);
router.route('/')
    .get(jobController.getJobs)
    .post(protect, canManageJobs, jobController.createJob);
router.route('/:id')
    .get(jobController.getJobById)
    .put(protect, canManageJobs, jobController.updateJob)
    .delete(protect, canManageJobs, jobController.deleteJob);

module.exports = router;
