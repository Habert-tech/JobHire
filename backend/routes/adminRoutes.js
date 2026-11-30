const express = require('express');
const Staff = require('../models/Staff');
const { protect, authorizeRoles } = require('../middleware/authMiddleware');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.use(protect, authorizeRoles(Staff.ROLES.ADMIN));

router.get('/stats', adminController.getStats);
router.get('/organizations', adminController.listOrganizations);
router.patch('/organizations/:id/verify', adminController.verifyOrganization);
router.get('/jobs', adminController.listJobs);
router.patch('/jobs/:id/moderate', adminController.moderateJob);
router.get('/users', adminController.listUsers);
router.patch('/users/:id/status', adminController.updateUserStatus);
router.get('/reports', adminController.listReports);
router.patch('/reports/:id', adminController.resolveReport);
router.get('/audit-logs', adminController.listAuditLogs);

module.exports = router;
