const express = require('express');
const router = express.Router();
const expenseItemController = require('../controllers/expenseItemController');
const { authenticateToken } = require('../middleware/authMiddleware');

// DELETE /expense-items/:id - Удалить ExpenseItem
router.delete('/:id', authenticateToken, expenseItemController.deleteExpenseItem);

// PUT /expense-items/:id - Обновить ExpenseItem (amount и/или quantity)
router.put('/:id', authenticateToken, expenseItemController.updateExpenseItem);

// POST /expenses/:expenseId/items - Добавить ExpenseItem к Expense
router.post('/expenses/:expenseId/items', authenticateToken, expenseItemController.addExpenseItem);

module.exports = router;
