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
                    items: {
                        include: {
                            item: {
                                include: {
                                    category: {
                                        select: { id: true, name: true, emoji: true }
                                    }
                                }
                            }
                        }
                    }
                },
                orderBy: {
                    date: 'desc'
                }
            });

            expenses.forEach(expense => {
                expense.items.forEach(expenseItem => {
                    if (typeof expenseItem.item.prices === 'string') {
                        expenseItem.item.prices = JSON.parse(expenseItem.item.prices);
                    }
                });
            });

            return { success: true, expenses };
        } catch (error) {
            console.error('Error getting expenses:', error);
            throw error;
        }
    }

    /**
     * Найти расход за конкретную дату (игнорируя время)
     * @param {string} userId - ID пользователя
     * @param {Date} date - Дата расхода
     * @param {object} tx - Prisma транзакция (опционально)
     * @returns {Promise<object|null>} - Expense или null
     */
    async findExpenseByDate(userId, date, tx = prisma) {
        const targetDate = new Date(date);

        // Начало дня (00:00:00.000)
        const startOfDay = new Date(
            targetDate.getFullYear(),
            targetDate.getMonth(),
            targetDate.getDate(),
            0, 0, 0, 0
        );

        // Конец дня (23:59:59.999)
        const endOfDay = new Date(
            targetDate.getFullYear(),
            targetDate.getMonth(),
            targetDate.getDate(),
            23, 59, 59, 999
        );

        const expense = await tx.expense.findFirst({
            where: {
                userId,
                date: {
                    gte: startOfDay,
                    lte: endOfDay
                }
            }
        });

        return expense;
    }

    /**
     * Создать расход с автодобавлением цены в item.prices
     * Использует Prisma транзакцию для атомарности
     */

    async createExpenseOld(userId, data) {
        try {
            const { items, date } = data;

            return await prisma.$transaction(async (tx) => {
                // 1. Создать expense
                const expense = await tx.expense.create({
                    data: {
                        userId,
                        date: date ? new Date(date) : new Date(),
                    }
                });

                // 2. Создать ExpenseItem для каждого товара + обновить prices
                for (const { itemId, amount } of items) {
                    // Проверка что товар существует и принадлежит пользователю
                    const item = await tx.item.findFirst({
                        where: { id: itemId, userId }
                    });

                    if (!item) {
                        throw new Error('Item not found');
                    }

                    // Создать ExpenseItem
                    await tx.expenseItem.create({
                        data: {
                            expenseId: expense.id,
                            itemId,
                            amount
                        }
                    });

                    // Автодобавление цены в item.prices (если её нет)
                    const prices = JSON.parse(item.prices);
                    if (!prices.includes(amount)) {
                        prices.push(amount);
                        prices.sort((a, b) => b - a); // последняя использованная сверху

                        await tx.item.update({
                            where: { id: itemId },
                            data: { prices: JSON.stringify(prices) }
                        });
                    }
                }

                // 3. Получить expense с items
                const result = await tx.expense.findUnique({
                    where: { id: expense.id },
                    include: {
                        items: {
                            include: {
                                item: {
                                    include: {
                                        category: {
                                            select: { id: true, name: true, emoji: true }
                                        }
                                    }
                                }
                            }
                        }
                    }
                });

                // Парсим prices для каждого item
                result.items.forEach(expenseItem => {
                    expenseItem.item.prices = JSON.parse(expenseItem.item.prices);
                });

                return { success: true, expense: result };
            });
        } catch (error) {
            console.error('Error creating expense:', error);
            throw error;
        }
    }


    async createExpense(userId, data) {
        const { items, date } = data;
        const itemIds = items.map(item => item.itemId);
        const targetDate = date ? new Date(date) : new Date();

        try {
            return await prisma.$transaction(async (tx) => {
                // 1. Проверка что все товары существуют и принадлежат пользователю
                const itemsInDb = await tx.item.findMany({
                    where: {
                        id: { in: itemIds },
                        userId: userId,
                    },
                });

                if (itemsInDb.length !== itemIds.length) {
                    throw new Error('One or more items not found or do not belong to the user');
                }

                // 2. Проверяем: есть ли уже Expense на эту дату?
                const existingExpense = await this.findExpenseByDate(userId, targetDate, tx);

                let expense;

                if (existingExpense) {
                    // 2a. Найден существующий расход → добавляем к нему ExpenseItem
                    console.log(`[createExpense] Found existing expense for date ${targetDate.toISOString().split('T')[0]}, adding items to it (id: ${existingExpense.id})`);

                    // Создаем новые ExpenseItem
                    await tx.expenseItem.createMany({
                        data: items.map(({ itemId, amount, quantity = 1 }) => ({
                            expenseId: existingExpense.id,
                            itemId,
                            amount,
                            quantity,
                        })),
                    });

                    // Загружаем обновленный expense
                    expense = await tx.expense.findUnique({
                        where: { id: existingExpense.id },
                        include: {
                            items: {
                                include: {
                                    item: { include: { category: true } },
                                },
                            },
                        },
                    });
                } else {
                    // 2b. Не найден → создаем новый Expense
                    console.log(`[createExpense] No expense found for date ${targetDate.toISOString().split('T')[0]}, creating new one`);

                    expense = await tx.expense.create({
                        data: {
                            userId,
                            date: targetDate,
                            items: {
                                createMany: {
                                    data: items.map(({ itemId, amount, quantity = 1 }) => ({
                                        itemId,
                                        amount,
                                        quantity,
                                    })),
                                },
                            },
                        },
                        include: {
                            items: {
                                include: {
                                    item: { include: { category: true } },
                                },
                            },
                        },
                    });
                }

                // 3. Обновляем prices для каждого товара
                const itemsMap = new Map(itemsInDb.map(item => [item.id, item]));
                const updatePromises = [];

                for (const { itemId, amount } of items) {
                    const item = itemsMap.get(itemId);
                    const prices = JSON.parse(item.prices);

                    if (!prices.includes(amount)) {
                        prices.push(amount);
                        prices.sort((a, b) => a - b);

                        updatePromises.push(tx.item.update({
                            where: { id: itemId },
                            data: { prices: JSON.stringify(prices) },
                        }));
                    }
                }

                await Promise.all(updatePromises);

                // 4. Парсим prices для каждого item в ответе
                expense.items.forEach(expenseItem => {
                    if (typeof expenseItem.item.prices === 'string') {
                        expenseItem.item.prices = JSON.parse(expenseItem.item.prices);
                    }
                });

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
                    items: {
                        include: {
                            item: {
                                include: {
                                    category: {
                                        select: { id: true, name: true, emoji: true }
                                    }
                                }
                            }
                        }
                    }
                }
            });

            if (!expense) {
                throw new Error('Expense not found');
            }

            expense.items.forEach(expenseItem => {
                if (typeof expenseItem.item.prices === 'string') {
                    expenseItem.item.prices = JSON.parse(expenseItem.item.prices);
                }
            });

            return { success: true, expense };
        } catch (error) {
            console.error('Error getting expense:', error);
            throw error;
        }
    }

    /**
     * Обновить расход (только дату, так как товары обновляются через ExpenseItem)
     */
    async updateExpense(expenseId, userId, data) {
        try {
            const { date, amount } = data;

            return await prisma.$transaction(async (tx) => {
                // Проверка прав доступа
                const expense = await tx.expense.findFirst({
                    where: { id: expenseId, userId }
                });

                if (!expense) {
                    throw new Error('Expense not found');
                }

                // Если передан amount, значит обновляем первый ExpenseItem (для обратной совместимости)
                if (amount !== undefined) {
                    if (typeof amount !== 'number' || amount <= 0) {
                        throw new Error('Amount must be a positive number');
                    }

                    // Получаем первый ExpenseItem
                    const expenseItems = await tx.expenseItem.findMany({
                        where: { expenseId },
                        take: 1
                    });

                    if (expenseItems.length === 0) {
                        throw new Error('Expense has no items');
                    }

                    const expenseItem = expenseItems[0];

                    // Обновляем amount
                    await tx.expenseItem.update({
                        where: { id: expenseItem.id },
                        data: { amount }
                    });

                    // Добавляем новую цену в item.prices
                    const item = await tx.item.findUnique({
                        where: { id: expenseItem.itemId }
                    });

                    if (item) {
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
                }

                const updateData = {};
                if (date !== undefined) {
                    updateData.date = new Date(date);
                }

                // Обновляем expense если есть что обновлять
                let updatedExpense;
                if (Object.keys(updateData).length > 0) {
                    updatedExpense = await tx.expense.update({
                        where: { id: expenseId },
                        data: updateData,
                        include: {
                            items: {
                                include: {
                                    item: {
                                        include: {
                                            category: {
                                                select: { id: true, name: true, emoji: true }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    });
                } else {
                    // Если ничего не обновляли, просто загружаем обновлённый expense
                    updatedExpense = await tx.expense.findUnique({
                        where: { id: expenseId },
                        include: {
                            items: {
                                include: {
                                    item: {
                                        include: {
                                            category: {
                                                select: { id: true, name: true, emoji: true }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    });
                }

                // Парсим prices
                updatedExpense.items.forEach(expenseItem => {
                    if (typeof expenseItem.item.prices === 'string') {
                        expenseItem.item.prices = JSON.parse(expenseItem.item.prices);
                    }
                });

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
                    items: {
                        include: {
                            item: {
                                include: {
                                    category: {
                                        select: { id: true, name: true, emoji: true }
                                    }
                                }
                            }
                        }
                    }
                }
            });

            // Считаем общую сумму и количество товаров
            let total = 0;
            let count = 0;

            expenses.forEach(expense => {
                expense.items.forEach(expenseItem => {
                    total += expenseItem.amount;
                    count++;
                });
            });

            // Группируем по категориям
            const grouped = {};

            expenses.forEach(expense => {
                expense.items.forEach(expenseItem => {
                    const catId = expenseItem.item.categoryId || 'null';

                    if (!grouped[catId]) {
                        grouped[catId] = {
                            id: expenseItem.item.categoryId,
                            name: expenseItem.item.category?.name || 'Без категории',
                            emoji: expenseItem.item.category?.emoji || null,
                            total: 0,
                            count: 0
                        };
                    }

                    grouped[catId].total += expenseItem.amount;
                    grouped[catId].count++;
                });
            });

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

    /**
     * Получить статистику по неделям месяца
     * Деление: 1-7, 8-14, 15-21, 22-31
     */
    async getWeeklyStats(userId, month) {
        try {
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

            // Получаем все расходы за месяц
            const expenses = await prisma.expense.findMany({
                where: {
                    userId,
                    date: {
                        gte: startDate,
                        lte: endDate
                    }
                },
                include: {
                    items: true
                }
            });

            // Инициализируем недели
            const weeks = [
                { week: 1, range: '1-7', total: 0 },
                { week: 2, range: '8-14', total: 0 },
                { week: 3, range: '15-21', total: 0 },
                { week: 4, range: '22-31', total: 0 }
            ];

            // Группируем расходы по неделям
            expenses.forEach(expense => {
                const day = expense.date.getDate();
                const weekNumber = Math.ceil(day / 7);
                const weekIndex = Math.min(weekNumber - 1, 3); // Ограничиваем 4-й неделей

                const expenseTotal = expense.items.reduce((sum, item) => {
                    return sum + (item.amount * item.quantity);
                }, 0);

                weeks[weekIndex].total += expenseTotal;
            });

            // Вычисляем общую сумму за месяц
            const monthlyTotal = weeks.reduce((sum, week) => sum + week.total, 0);

            return {
                success: true,
                weeklyStats: {
                    period: {
                        month: periodMonth,
                        startDate: startDate.toISOString(),
                        endDate: endDate.toISOString()
                    },
                    monthlyTotal,
                    weeks
                }
            };
        } catch (error) {
            console.error('Error getting weekly stats:', error);
            throw error;
        }
    }
}

module.exports = new ExpenseService();
