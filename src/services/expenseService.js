const prisma = require('../utils/database');

class ExpenseService {
    /**
     * Получить все расходы пользователя с фильтрацией
     * Фильтры: month, startDate, endDate, categoryId, itemId
     */
    async getAllExpenses(userId, filters = {}) {
        try {
            const { month, startDate, endDate, categoryId, itemId } = filters;
            const where = { userId };

            // Фильтр по месяцу (приоритетнее чем startDate/endDate)
            if (month) {
                const [year, monthNum] = month.split('-');
                const start = new Date(year, monthNum - 1, 1);
                const end = new Date(year, monthNum, 0, 23, 59, 59, 999);

                where.date = {
                    gte: start,
                    lte: end
                };
            } else {
                // Фильтр по диапазону дат
                if (startDate || endDate) {
                    where.date = {};
                    if (startDate) where.date.gte = new Date(startDate);
                    if (endDate) where.date.lte = new Date(endDate);
                }
            }

            // Фильтр по товару
            if (itemId) {
                where.itemId = itemId;
            }

            // Фильтр по категории (через вложенный where)
            if (categoryId !== undefined) {
                if (categoryId === 'null') {
                    where.item = { categoryId: null };
                } else {
                    where.item = { categoryId: categoryId };
                }
            }

            const expenses = await prisma.expense.findMany({
                where,
                include: {
                    item: {
                        include: {
                            category: {
                                select: { id: true, name: true, emoji: true }
                            }
                        }
                    }
                },
                orderBy: {
                    date: 'desc' // новые сначала
                }
            });

            return { success: true, expenses };
        } catch (error) {
            console.error('Error getting expenses:', error);
            throw error;
        }
    }

    /**
     * Создать расход с автодобавлением цены в item.prices
     * Использует Prisma транзакцию для атомарности
     */
    async createExpense(userId, data) {
        try {
            const { itemId, amount, date } = data;

            // Валидация
            if (!itemId) {
                throw new Error('Item ID is required');
            }

            if (!amount || typeof amount !== 'number' || amount <= 0) {
                throw new Error('Amount must be a positive number');
            }

            return await prisma.$transaction(async (tx) => {
                // 1. Проверяем что товар существует и принадлежит пользователю
                const item = await tx.item.findFirst({
                    where: { id: itemId, userId }
                });

                if (!item) {
                    throw new Error('Item not found');
                }

                // 2. Создаём расход
                const expense = await tx.expense.create({
                    data: {
                        amount,
                        date: date ? new Date(date) : new Date(),
                        itemId,
                        userId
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

                // 3. Автодобавление цены в item.prices (если её нет)
                const prices = JSON.parse(item.prices);
                if (!prices.includes(amount)) {
                    prices.push(amount);
                    prices.sort((a, b) => a - b);

                    await tx.item.update({
                        where: { id: itemId },
                        data: { prices: JSON.stringify(prices) }
                    });

                    // Обновляем item в ответе с новыми ценами
                    expense.item.prices = prices;
                }

                return { success: true, expense };
            });
        } catch (error) {
            console.error('Error creating expense:', error);
            throw error;
        }
    }

    /**
     * Получить конкретный расход по ID
     */
    async getExpenseById(expenseId, userId) {
        try {
            const expense = await prisma.expense.findFirst({
                where: {
                    id: expenseId,
                    userId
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

            if (!expense) {
                throw new Error('Expense not found');
            }

            // Парсим prices для консистентности
            expense.item.prices = JSON.parse(expense.item.prices);

            return { success: true, expense };
        } catch (error) {
            console.error('Error getting expense:', error);
            throw error;
        }
    }

    /**
     * Обновить расход с автодобавлением новой цены при изменении amount
     */
    async updateExpense(expenseId, userId, data) {
        try {
            const { amount, date, itemId } = data;

            return await prisma.$transaction(async (tx) => {
                // 1. Проверка прав доступа
                const expense = await tx.expense.findFirst({
                    where: { id: expenseId, userId }
                });

                if (!expense) {
                    throw new Error('Expense not found');
                }

                const updateData = {};

                // Обновление amount
                if (amount !== undefined) {
                    if (typeof amount !== 'number' || amount <= 0) {
                        throw new Error('Amount must be a positive number');
                    }
                    updateData.amount = amount;
                }

                // Обновление date
                if (date !== undefined) {
                    updateData.date = new Date(date);
                }

                // Обновление itemId
                if (itemId !== undefined) {
                    // Проверяем что новый товар существует
                    const newItem = await tx.item.findFirst({
                        where: { id: itemId, userId }
                    });

                    if (!newItem) {
                        throw new Error('Item not found');
                    }

                    updateData.itemId = itemId;
                }

                // 2. Обновляем расход
                const updatedExpense = await tx.expense.update({
                    where: { id: expenseId },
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

                // 3. Автодобавление новой цены в item.prices (если amount изменился)
                if (amount !== undefined) {
                    const item = updatedExpense.item;
                    const prices = JSON.parse(item.prices);

                    if (!prices.includes(amount)) {
                        prices.push(amount);
                        prices.sort((a, b) => a - b);

                        await tx.item.update({
                            where: { id: updatedExpense.itemId },
                            data: { prices: JSON.stringify(prices) }
                        });

                        // Обновляем prices в ответе
                        updatedExpense.item.prices = prices;
                    } else {
                        updatedExpense.item.prices = prices;
                    }
                } else {
                    // Парсим prices если amount не менялся
                    updatedExpense.item.prices = JSON.parse(updatedExpense.item.prices);
                }

                return { success: true, expense: updatedExpense };
            });
        } catch (error) {
            console.error('Error updating expense:', error);
            throw error;
        }
    }

    /**
     * Удалить расход
     */
    async deleteExpense(expenseId, userId) {
        try {
            const expense = await prisma.expense.findFirst({
                where: { id: expenseId, userId }
            });

            if (!expense) {
                throw new Error('Expense not found');
            }

            await prisma.expense.delete({
                where: { id: expenseId }
            });

            return { success: true, message: 'Expense deleted successfully' };
        } catch (error) {
            console.error('Error deleting expense:', error);
            throw error;
        }
    }

    /**
     * Получить статистику за период
     * По умолчанию - текущий месяц
     */
    async getStats(userId, filters = {}) {
        try {
            const { month } = filters;

            // Определяем период
            let startDate, endDate, periodMonth;

            if (month) {
                const [year, monthNum] = month.split('-');
                startDate = new Date(year, monthNum - 1, 1);
                endDate = new Date(year, monthNum, 0, 23, 59, 59, 999);
                periodMonth = month;
            } else {
                // Текущий месяц по умолчанию
                const now = new Date();
                startDate = new Date(now.getFullYear(), now.getMonth(), 1);
                endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
                periodMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            }

            // Получаем все расходы за период
            const expenses = await prisma.expense.findMany({
                where: {
                    userId,
                    date: {
                        gte: startDate,
                        lte: endDate
                    }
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

            // Считаем общую сумму и количество
            const total = expenses.reduce((sum, e) => sum + e.amount, 0);
            const count = expenses.length;

            // Группируем по категориям
            const grouped = expenses.reduce((acc, expense) => {
                const catId = expense.item.categoryId || 'null';

                if (!acc[catId]) {
                    acc[catId] = {
                        id: expense.item.categoryId,
                        name: expense.item.category?.name || 'Без категории',
                        emoji: expense.item.category?.emoji || null,
                        total: 0,
                        count: 0
                    };
                }

                acc[catId].total += expense.amount;
                acc[catId].count++;

                return acc;
            }, {});

            // Добавляем проценты и сортируем по убыванию total
            const byCategory = Object.values(grouped)
                .map(cat => ({
                    ...cat,
                    percentage: total > 0 ? parseFloat((cat.total / total * 100).toFixed(1)) : 0
                }))
                .sort((a, b) => b.total - a.total);

            const topCategory = byCategory[0] || null;

            return {
                success: true,
                stats: {
                    period: {
                        month: periodMonth,
                        startDate: startDate.toISOString(),
                        endDate: endDate.toISOString()
                    },
                    total,
                    count,
                    topCategory,
                    byCategory
                }
            };
        } catch (error) {
            console.error('Error getting stats:', error);
            throw error;
        }
    }
}

module.exports = new ExpenseService();
