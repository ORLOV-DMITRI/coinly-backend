const expenseItemService = require('../services/expenseItemService');

class ExpenseItemController {
    /**
     * DELETE /expense-items/:id
     * Удалить ExpenseItem
     */
    async deleteExpenseItem(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await expenseItemService.deleteExpenseItem(id, userId);

            res.status(200).json({
                success: true,
                message: result.message
            });
        } catch (error) {
            console.error('Error in deleteExpenseItem:', error);

            if (error.message === 'ExpenseItem not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Access denied') {
                return res.status(403).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to delete ExpenseItem'
            });
        }
    }

    /**
     * PUT /expense-items/:id
     * Обновить ExpenseItem (amount и/или quantity)
     */
    async updateExpenseItem(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;
            const { amount, quantity } = req.body;

            // Проверка что передан хотя бы один параметр
            if (amount === undefined && quantity === undefined) {
                return res.status(400).json({
                    success: false,
                    message: 'At least one field (amount or quantity) must be provided'
                });
            }

            const result = await expenseItemService.updateExpenseItem(id, userId, {
                amount,
                quantity
            });

            res.status(200).json({
                success: true,
                message: 'ExpenseItem updated successfully',
                expenseItem: result.expenseItem
            });
        } catch (error) {
            console.error('Error in updateExpenseItem:', error);

            if (error.message === 'ExpenseItem not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Access denied') {
                return res.status(403).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Amount must be a positive number' ||
                error.message === 'Quantity must be a positive integer') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update ExpenseItem'
            });
        }
    }

    /**
     * POST /expenses/:expenseId/items
     * Добавить ExpenseItem к существующему Expense
     */
    async addExpenseItem(req, res) {
        try {
            const userId = req.user.userId;
            const { expenseId } = req.params;
            const { itemId, amount, quantity } = req.body;

            // Базовая валидация
            if (!itemId) {
                return res.status(400).json({
                    success: false,
                    message: 'itemId is required'
                });
            }

            if (!amount || typeof amount !== 'number' || amount <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Amount must be a positive number'
                });
            }

            const result = await expenseItemService.addExpenseItem(expenseId, userId, {
                itemId,
                amount,
                quantity
            });

            res.status(201).json({
                success: true,
                message: 'ExpenseItem added successfully',
                expenseItem: result.expenseItem
            });
        } catch (error) {
            console.error('Error in addExpenseItem:', error);

            if (error.message === 'Expense not found' ||
                error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Quantity must be a positive integer' ||
                error.message === 'itemId is required' ||
                error.message === 'Amount must be a positive number') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to add ExpenseItem'
            });
        }
    }
}

module.exports = new ExpenseItemController();
