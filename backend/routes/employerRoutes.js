const express = require('express');
const Staff = require('../models/Staff');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const employerController = require('../controllers/employerController');
const jobController = require('../controllers/jobController');

const router = express.Router();
const employerAccess = authorizeRoles(Staff.ROLES.EMPLOYER);

router.use(protect, employerAccess);
router.post('/organization', employerController.createOrganization);
router.get('/organization/me', employerController.getMyOrganization);
router.patch('/organization/me', employerController.updateMyOrganization);
router.get('/jobs', employerController.getMyJobs);
router.post('/jobs', jobController.createJob);
router.patch('/jobs/:id', jobController.updateJob);
router.get('/jobs/:id/applications', employerController.getJobApplications);
router.patch('/applications/:id', employerController.updateApplication);

module.exports = router;
