const express = require('express');
const Staff = require('../models/Staff');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const candidateController = require('../controllers/candidateController');

const router = express.Router();
const candidateAccess = authorizeRoles(Staff.ROLES.JOBSEEKER, 'student');

router.use(protect, candidateAccess);
router.get('/me', candidateController.getProfile);
router.patch('/me', candidateController.updateProfile);

module.exports = router;
