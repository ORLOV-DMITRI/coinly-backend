const userService = require('../services/userService');

class UserController {
    async updateBudget(req, res) {
        try {
            const userId = req.user.userId;
            const { monthlyBudget } = req.body;

            // Валидация
            if (!monthlyBudget) {
                return res.status(400).json({
                    success: false,
                    message: 'Monthly budget is required'
                });
            }

            if (typeof monthlyBudget !== 'number') {
                return res.status(400).json({
                    success: false,
                    message: 'Monthly budget must be a number'
                });
            }

            const result = await userService.updateBudget(userId, monthlyBudget);

            res.status(200).json({
                success: true,
                message: 'Budget updated successfully',
                user: result.user
            });
        } catch (error) {
            console.error('Error in updateBudget:', error);

            // Обработка ошибок из сервиса
            if (error.message === 'Monthly budget must be greater than 0' ||
                error.message === 'Monthly budget is too large' ||
                error.message === 'Monthly budget must be a valid number') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'User not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update budget'
            });
        }
    }
}

module.exports = new UserController();