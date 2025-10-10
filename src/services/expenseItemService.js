const prisma = require('../utils/database');

class ExpenseItemService {
    /**
     * Удалить ExpenseItem
     * @param {string} expenseItemId - ID ExpenseItem
     * @param {string} userId - ID пользователя (для проверки прав)
     * @returns {Promise<object>}
     */
    async deleteExpenseItem(expenseItemId, userId) {
        try {
            // Проверка прав доступа: ExpenseItem принадлежит пользователю
            const expenseItem = await prisma.expenseItem.findUnique({
                where: { id: expenseItemId },
                include: {
                    expense: {
                        select: { userId: true }
                    }
                }
            });

            if (!expenseItem) {
                throw new Error('ExpenseItem not found');
            }

            if (expenseItem.expense.userId !== userId) {
                throw new Error('Access denied');
            }

            // Удаляем ExpenseItem
            await prisma.expenseItem.delete({
                where: { id: expenseItemId }
            });

            return { success: true, message: 'ExpenseItem deleted successfully' };
        } catch (error) {
            console.error('Error deleting ExpenseItem:', error);
            throw error;
        }
    }

    /**
     * Обновить ExpenseItem (amount и/или quantity)
     * @param {string} expenseItemId - ID ExpenseItem
     * @param {string} userId - ID пользователя (для проверки прав)
     * @param {object} data - { amount?, quantity? }
     * @returns {Promise<object>}
     */
    async updateExpenseItem(expenseItemId, userId, data) {
        try {
            const { amount, quantity } = data;

            // Валидация
            if (amount !== undefined && (typeof amount !== 'number' || amount <= 0)) {
                throw new Error('Amount must be a positive number');
            }

            if (quantity !== undefined && (!Number.isInteger(quantity) || quantity <= 0)) {
                throw new Error('Quantity must be a positive integer');
            }

            // Проверка прав доступа
            const expenseItem = await prisma.expenseItem.findUnique({
                where: { id: expenseItemId },
                include: {
                    expense: {
                        select: { userId: true }
                    },
                    item: true
                }
            });

            if (!expenseItem) {
                throw new Error('ExpenseItem not found');
            }

            if (expenseItem.expense.userId !== userId) {
                throw new Error('Access denied');
            }

            return await prisma.$transaction(async (tx) => {
                // Обновляем ExpenseItem
                const updateData = {};
                if (amount !== undefined) updateData.amount = amount;
                if (quantity !== undefined) updateData.quantity = quantity;

                const updated = await tx.expenseItem.update({
                    where: { id: expenseItemId },
                    data: updateData,
                    include: {
                        item: {
                            include: {
                                category: {
                                    select: { id: true, name: true, emoji: true }
                                }
                            }
                        }
                    }
                });

                // Если обновили amount, добавляем в item.prices
                if (amount !== undefined) {
                    const item = expenseItem.item;
                    const prices = JSON.parse(item.prices);

                    if (!prices.includes(amount)) {
                        prices.push(amount);
                        prices.sort((a, b) => a - b);

                        await tx.item.update({
                            where: { id: item.id },
                            data: { prices: JSON.stringify(prices) }
                        });
                    }
                }

                // Парсим prices
                if (typeof updated.item.prices === 'string') {
                    updated.item.prices = JSON.parse(updated.item.prices);
                }

                return { success: true, expenseItem: updated };
            });
        } catch (error) {
            console.error('Error updating ExpenseItem:', error);
            throw error;
        }
    }

    /**
     * Добавить ExpenseItem к существующему Expense
     * @param {string} expenseId - ID Expense
     * @param {string} userId - ID пользователя (для проверки прав)
     * @param {object} data - { itemId, amount, quantity }
     * @returns {Promise<object>}
     */
    async addExpenseItem(expenseId, userId, data) {
        try {
            const { itemId, amount, quantity = 1 } = data;

            // Валидация
            if (!itemId) {
                throw new Error('itemId is required');
            }

            if (!amount || typeof amount !== 'number' || amount <= 0) {
                throw new Error('Amount must be a positive number');
            }

            if (!Number.isInteger(quantity) || quantity <= 0) {
                throw new Error('Quantity must be a positive integer');
            }

            // Проверка прав доступа к Expense
            const expense = await prisma.expense.findFirst({
                where: { id: expenseId, userId }
            });

            if (!expense) {
                throw new Error('Expense not found');
            }

            // Проверка что Item существует и принадлежит пользователю
            const item = await prisma.item.findFirst({
                where: { id: itemId, userId }
            });

            if (!item) {
                throw new Error('Item not found');
            }

            return await prisma.$transaction(async (tx) => {
                // Создаём ExpenseItem
                const expenseItem = await tx.expenseItem.create({
                    data: {
                        expenseId,
                        itemId,
                        amount,
                        quantity
                    },
                    include: {
                        item: {
                            include: {
                                category: {
                                    select: { id: true, name: true, emoji: true }
                                }
                            }
                        }
                    }
                });

                // Добавляем amount в item.prices
                const prices = JSON.parse(item.prices);
                if (!prices.includes(amount)) {
                    prices.push(amount);
                    prices.sort((a, b) => a - b);

                    await tx.item.update({
                        where: { id: itemId },
                        data: { prices: JSON.stringify(prices) }
                    });
                }

                // Парсим prices
                if (typeof expenseItem.item.prices === 'string') {
                    expenseItem.item.prices = JSON.parse(expenseItem.item.prices);
                }

                return { success: true, expenseItem };
            });
        } catch (error) {
            console.error('Error adding ExpenseItem:', error);
            throw error;
        }
    }
}

module.exports = new ExpenseItemService();
