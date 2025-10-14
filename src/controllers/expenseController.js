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
            const { items, date } = req.body;

            // Базовая валидация
            if (!items || !Array.isArray(items) || items.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Items array is required and must not be empty'
                });
            }

            // Валидация каждого item
            for (const item of items) {
                if (!item.itemId) {
                    return res.status(400).json({
                        success: false,
                        message: 'Each item must have itemId'
                    });
                }
                if (!item.amount || typeof item.amount !== 'number' || item.amount <= 0) {
                    return res.status(400).json({
                        success: false,
                        message: 'Each item must have valid amount (positive number)'
                    });
                }
                if (item.quantity !== undefined && (!Number.isInteger(item.quantity) || item.quantity <= 0)) {
                    return res.status(400).json({
                        success: false,
                        message: 'Each item quantity must be a positive integer'
                    });
                }
            }

            const result = await expenseService.createExpense(userId, {
                items,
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
            const { month, period, value, groupBy } = req.query;

            // Валидация period
            if (period && !['week', 'month', 'year'].includes(period)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid period. Must be: week, month, or year'
                });
            }

            // Валидация groupBy
            if (groupBy && !['category', 'item'].includes(groupBy)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid groupBy. Must be: category or item'
                });
            }

            // Валидация value для period
            if (period && !value) {
                return res.status(400).json({
                    success: false,
                    message: 'Value is required when period is specified'
                });
            }

            // Валидация для week: value должен быть 1-4
            if (period === 'week') {
                const weekNum = parseInt(value);
                if (isNaN(weekNum) || weekNum < 1 || weekNum > 4) {
                    return res.status(400).json({
                        success: false,
                        message: 'Week value must be a number between 1 and 4'
                    });
                }
            }

            // Валидация для month: value должен быть формата YYYY-MM
            if (period === 'month' && value) {
                const monthRegex = /^\d{4}-\d{2}$/;
                if (!monthRegex.test(value)) {
                    return res.status(400).json({
                        success: false,
                        message: 'Month value must be in format YYYY-MM'
                    });
                }
            }

            // Валидация для year: value должен быть формата YYYY
            if (period === 'year' && value) {
                const yearNum = parseInt(value);
                if (isNaN(yearNum) || value.length !== 4) {
                    return res.status(400).json({
                        success: false,
                        message: 'Year value must be a 4-digit number'
                    });
                }
            }

            const result = await expenseService.getStats(userId, {
                month,
                period,
                value,
                groupBy
            });

            res.status(200).json({
                success: true,
                stats: result.stats
            });
        } catch (error) {
            console.error('Error in getStats:', error);

            // Обработка специфичных ошибок из сервиса
            if (error.message.includes('must be between') ||
                error.message.includes('Invalid period')) {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to get statistics'
            });
        }
    }

    async getWeeklyStats(req, res) {
        try {
            const userId = req.user.userId;
            const { month } = req.query;

            const result = await expenseService.getWeeklyStats(userId, month);

            res.status(200).json({
                success: true,
                weeklyStats: result.weeklyStats
            });
        } catch (error) {
            console.error('Error in getWeeklyStats:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to get weekly statistics'
            });
        }
    }
}

module.exports = new ExpenseController();
