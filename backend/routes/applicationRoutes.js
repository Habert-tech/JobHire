const express = require('express');
const Staff = require('../models/Staff');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const applicationController = require('../controllers/applicationController');

const router = express.Router();
const candidateAccess = authorizeRoles(Staff.ROLES.JOBSEEKER, 'student');

router.get('/me', protect, candidateAccess, applicationController.getMyApplications);
router.patch('/:id/withdraw', protect, candidateAccess, applicationController.withdrawApplication);
router.get('/:id/resume', protect, applicationController.downloadResume);

module.exports = router;
