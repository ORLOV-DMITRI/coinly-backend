const express = require('express');
const router = express.Router();
const expenseController = require('../controllers/expenseController');
const { authenticateToken } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, expenseController.getAllExpenses);
router.post('/', authenticateToken, expenseController.createExpense);
router.get('/stats', authenticateToken, expenseController.getStats);
router.get('/:id', authenticateToken, expenseController.getExpenseById);
router.put('/:id', authenticateToken, expenseController.updateExpense);
router.delete('/:id', authenticateToken, expenseController.deleteExpense);

module.exports = router;
