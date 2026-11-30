const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const aiController = require('../controllers/aiController');

const router = express.Router();

router.post('/chat', aiController.chat);
router.post('/ai/chat', aiController.chat);
router.get('/ai/tools', protect, aiController.listTools);
router.post('/ai/tools/:toolName', protect, aiController.invokeTool);

module.exports = router;
