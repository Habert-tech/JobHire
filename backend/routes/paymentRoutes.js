const express = require('express');

const router = express.Router();

router.use((req, res) => {
    return res.status(501).json({ message: 'Payment routes are not implemented' });
});

module.exports = router;
