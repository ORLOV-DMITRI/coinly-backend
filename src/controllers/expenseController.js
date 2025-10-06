const expenseService = require('../services/expenseService');

class ExpenseController {
    async getAllExpenses(req, res) {
        try {
            const userId = req.user.userId;
            const { month, startDate, endDate, categoryId, itemId } = req.query;

            const result = await expenseService.getAllExpenses(userId, {
                month,
                startDate,
                endDate,
                categoryId,
                itemId
            });

            res.status(200).json({
                success: true,
                expenses: result.expenses
            });
        } catch (error) {
            console.error('Error in getAllExpenses:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to get expenses'
            });
        }
    }

    async createExpense(req, res) {
        try {
            const userId = req.user.userId;
            const { itemId, amount, date } = req.body;

            // Базовая валидация
            if (!itemId) {
                return res.status(400).json({
                    success: false,
                    message: 'Item ID is required'
                });
            }

            if (!amount) {
                return res.status(400).json({
                    success: false,
                    message: 'Amount is required'
                });
            }

            if (typeof amount !== 'number' || amount <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Amount must be a positive number'
                });
            }

            const result = await expenseService.createExpense(userId, {
                itemId,
                amount,
                date
            });

            res.status(201).json({
                success: true,
                message: 'Expense created successfully',
                expense: result.expense
            });
        } catch (error) {
            console.error('Error in createExpense:', error);

            if (error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Item ID is required' ||
                error.message === 'Amount must be a positive number') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to create expense'
            });
        }
    }

    async getExpenseById(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await expenseService.getExpenseById(id, userId);

            res.status(200).json({
                success: true,
                expense: result.expense
            });
        } catch (error) {
            console.error('Error in getExpenseById:', error);

            if (error.message === 'Expense not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to get expense'
            });
        }
    }

    async updateExpense(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;
            const { amount, date, itemId } = req.body;

            const result = await expenseService.updateExpense(id, userId, {
                amount,
                date,
                itemId
            });

            res.status(200).json({
                success: true,
                message: 'Expense updated successfully',
                expense: result.expense
            });
        } catch (error) {
            console.error('Error in updateExpense:', error);

            if (error.message === 'Expense not found' ||
                error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Amount must be a positive number') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update expense'
            });
        }
    }

    async deleteExpense(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await expenseService.deleteExpense(id, userId);

            res.status(200).json({
                success: true,
                message: result.message
            });
        } catch (error) {
            console.error('Error in deleteExpense:', error);

            if (error.message === 'Expense not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to delete expense'
            });
        }
    }

    async getStats(req, res) {
        try {
            const userId = req.user.userId;
            const { month } = req.query;

            const result = await expenseService.getStats(userId, { month });

            res.status(200).json({
                success: true,
                stats: result.stats
            });
        } catch (error) {
            console.error('Error in getStats:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to get statistics'
            });
        }
    }
}

module.exports = new ExpenseController();
