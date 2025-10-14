const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticateToken } = require('../middleware/authMiddleware');

router.put('/budget', authenticateToken, userController.updateBudget);

module.exports = router;