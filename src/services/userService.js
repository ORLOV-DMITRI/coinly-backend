const prisma = require('../utils/database');

class UserService {
    async updateBudget(userId, monthlyBudget) {
        try {
            // Валидация
            if (!monthlyBudget || typeof monthlyBudget !== 'number') {
                throw new Error('Monthly budget must be a valid number');
            }

            if (monthlyBudget <= 0) {
                throw new Error('Monthly budget must be greater than 0');
            }

            if (monthlyBudget > 10000000) {
                throw new Error('Monthly budget is too large');
            }

            // Проверка существования пользователя
            const existingUser = await prisma.user.findUnique({
                where: { id: userId }
            });

            if (!existingUser) {
                throw new Error('User not found');
            }

            // Обновление бюджета
            const updatedUser = await prisma.user.update({
                where: { id: userId },
                data: { monthlyBudget },
                select: {
                    id: true,
                    email: true,
                    name: true,
                    monthlyBudget: true,
                    createdAt: true
                }
            });

            return { success: true, user: updatedUser };
        } catch (error) {
            console.error('Error updating budget:', error);
            throw error;
        }
    }
}

module.exports = new UserService();