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
     * Поддерживает фильтрацию по периоду (week/month/year) и группировку (category/item)
     */
    async getStats(userId, filters = {}) {
        try {
            const { month, period, value, groupBy = 'category' } = filters;

            // Получаем monthStartDay из профиля пользователя
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { monthStartDay: true }
            });

            const monthStartDay = user?.monthStartDay || 1;

            // Определяем период
            let startDate, endDate, periodType, periodValue;

            // Новая логика: period + value (week/month/year)
            if (period && value) {
                const result = this._calculatePeriod(period, value, monthStartDay);
                startDate = result.startDate;
                endDate = result.endDate;
                periodType = result.type;
                periodValue = result.value;
            }
            // Старая логика: month (для обратной совместимости)
            else if (month) {
                const [year, monthNum] = month.split('-');
                startDate = new Date(year, monthNum - 1, monthStartDay);
                endDate = new Date(year, monthNum, monthStartDay - 1, 23, 59, 59, 999);
                periodType = 'month';
                periodValue = month;
            }
            // По умолчанию: текущий финансовый месяц
            else {
                const now = new Date();
                const today = now.getDate();
                const currentMonth = now.getMonth();
                const currentYear = now.getFullYear();

                if (today >= monthStartDay) {
                    // Текущий финансовый месяц
                    startDate = new Date(currentYear, currentMonth, monthStartDay);
                    endDate = new Date(currentYear, currentMonth + 1, monthStartDay - 1, 23, 59, 59, 999);
                    periodValue = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
                } else {
                    // Прошлый финансовый месяц
                    startDate = new Date(currentYear, currentMonth - 1, monthStartDay);
                    endDate = new Date(currentYear, currentMonth, monthStartDay - 1, 23, 59, 59, 999);
                    periodValue = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
                }

                periodType = 'month';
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
                    total += expenseItem.amount * expenseItem.quantity;
                    count += expenseItem.quantity;
                });
            });

            // Группируем данные в зависимости от groupBy
            let byCategory, byItem, topCategory;

            if (groupBy === 'item') {
                byItem = this._groupByItem(expenses, total);
            } else {
                // Группировка по категориям (по умолчанию)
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

                        grouped[catId].total += expenseItem.amount * expenseItem.quantity;
                        grouped[catId].count += expenseItem.quantity;
                    });
                });

                // Добавляем проценты и сортируем по убыванию total
                byCategory = Object.values(grouped)
                    .map(cat => ({
                        ...cat,
                        percentage: total > 0 ? parseFloat((cat.total / total * 100).toFixed(1)) : 0
                    }))
                    .sort((a, b) => b.total - a.total);

                topCategory = byCategory[0] || null;
            }

            const stats = {
                period: {
                    type: periodType,
                    value: periodValue,
                    startDate: startDate.toISOString(),
                    endDate: endDate.toISOString()
                },
                total,
                count
            };

            // Добавляем данные в зависимости от groupBy
            if (groupBy === 'item') {
                stats.byItem = byItem;
            } else {
                stats.byCategory = byCategory;
                stats.topCategory = topCategory;
            }

            return {
                success: true,
                stats
            };
        } catch (error) {
            console.error('Error getting stats:', error);
            throw error;
        }
    }

    /**
     * Получить статистику по неделям финансового месяца
     * Деление на 4 недели относительно monthStartDay
     */
    async getWeeklyStats(userId, month) {
        try {
            // Получаем monthStartDay из профиля пользователя
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { monthStartDay: true }
            });

            const monthStartDay = user?.monthStartDay || 1;

            // Определяем период финансового месяца
            let startDate, endDate, periodMonth;

            if (month) {
                const [year, monthNum] = month.split('-');
                // Финансовый месяц начинается с monthStartDay
                startDate = new Date(year, monthNum - 1, monthStartDay);
                // И заканчивается за день до следующего monthStartDay
                endDate = new Date(year, monthNum, monthStartDay - 1, 23, 59, 59, 999);
                periodMonth = month;
            } else {
                // Текущий финансовый месяц
                const now = new Date();
                const today = now.getDate();
                const currentMonth = now.getMonth();
                const currentYear = now.getFullYear();

                if (today >= monthStartDay) {
                    // Текущий финансовый месяц
                    startDate = new Date(currentYear, currentMonth, monthStartDay);
                    endDate = new Date(currentYear, currentMonth + 1, monthStartDay - 1, 23, 59, 59, 999);
                    periodMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
                } else {
                    // Прошлый финансовый месяц
                    startDate = new Date(currentYear, currentMonth - 1, monthStartDay);
                    endDate = new Date(currentYear, currentMonth, monthStartDay - 1, 23, 59, 59, 999);
                    periodMonth = `${currentYear}-${String(currentMonth).padStart(2, '0')}`;
                }
            }

            // Рассчитываем количество дней в финансовом месяце
            const daysInFinancialMonth = Math.ceil(
                (endDate - startDate) / (1000 * 60 * 60 * 24)
            ) + 1;

            // Делим на 4 недели
            const daysPerWeek = Math.ceil(daysInFinancialMonth / 4);

            // Получаем все расходы за финансовый месяц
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

            // Инициализируем недели с динамическими границами
            const weeks = [];
            for (let i = 0; i < 4; i++) {
                const weekStartDay = i * daysPerWeek;
                const weekEndDay = i === 3 ? daysInFinancialMonth - 1 : (i + 1) * daysPerWeek - 1;

                const weekStart = new Date(startDate);
                weekStart.setDate(weekStart.getDate() + weekStartDay);

                const weekEnd = new Date(startDate);
                weekEnd.setDate(weekEnd.getDate() + weekEndDay);

                weeks.push({
                    week: i + 1,
                    range: `${weekStart.getDate()}-${weekEnd.getDate()}`,
                    total: 0
                });
            }

            // Группируем расходы по неделям
            expenses.forEach(expense => {
                // Вычисляем день относительно начала финансового месяца
                const daysSinceStart = Math.floor(
                    (expense.date - startDate) / (1000 * 60 * 60 * 24)
                );

                // Определяем номер недели
                const weekIndex = Math.min(Math.floor(daysSinceStart / daysPerWeek), 3);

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

    /**
     * Вспомогательный метод: рассчитать период (week/month/year)
     * @param {string} period - Тип периода: week, month, year
     * @param {string} value - Значение периода
     * @param {number} monthStartDay - День начала финансового месяца (1-28)
     * @private
     */
    _calculatePeriod(period, value, monthStartDay = 1) {
        const now = new Date();
        let startDate, endDate, type, periodValue;

        if (period === 'week') {
            // value = 1-4 (номер недели в финансовом месяце)
            const weekNumber = parseInt(value);
            if (weekNumber < 1 || weekNumber > 4) {
                throw new Error('Week number must be between 1 and 4');
            }

            // Вычисляем границы недели в финансовом месяце
            const today = now.getDate();
            const currentMonth = now.getMonth();
            const currentYear = now.getFullYear();

            // Определяем начало текущего финансового месяца
            let financialMonthStart;
            if (today >= monthStartDay) {
                // Мы в текущем финансовом месяце
                financialMonthStart = new Date(currentYear, currentMonth, monthStartDay);
            } else {
                // Мы в прошлом финансовом месяце
                financialMonthStart = new Date(currentYear, currentMonth - 1, monthStartDay);
            }

            // Рассчитываем количество дней в финансовом месяце
            const financialMonthEnd = new Date(financialMonthStart);
            financialMonthEnd.setMonth(financialMonthEnd.getMonth() + 1);
            financialMonthEnd.setDate(financialMonthEnd.getDate() - 1);

            const daysInFinancialMonth = Math.ceil(
                (financialMonthEnd - financialMonthStart) / (1000 * 60 * 60 * 24)
            ) + 1;

            // Делим финансовый месяц на 4 недели
            const daysPerWeek = Math.ceil(daysInFinancialMonth / 4);

            // Вычисляем границы недели
            const weekStartDay = (weekNumber - 1) * daysPerWeek;
            const weekEndDay = weekNumber === 4 ? daysInFinancialMonth - 1 : weekNumber * daysPerWeek - 1;

            startDate = new Date(financialMonthStart);
            startDate.setDate(startDate.getDate() + weekStartDay);
            startDate.setHours(0, 0, 0, 0);

            endDate = new Date(financialMonthStart);
            endDate.setDate(endDate.getDate() + weekEndDay);
            endDate.setHours(23, 59, 59, 999);

            type = 'week';
            periodValue = `${weekNumber}`;
        } else if (period === 'month') {
            // value = YYYY-MM (месяц когда начался финансовый период)
            const [year, monthNum] = value.split('-');

            // Начало финансового месяца
            startDate = new Date(year, monthNum - 1, monthStartDay, 0, 0, 0, 0);

            // Конец финансового месяца = начало следующего - 1 день
            endDate = new Date(year, monthNum, monthStartDay - 1, 23, 59, 59, 999);

            type = 'month';
            periodValue = value;
        } else if (period === 'year') {
            // value = YYYY
            const year = parseInt(value);
            startDate = new Date(year, 0, 1, 0, 0, 0, 0);
            endDate = new Date(year, 11, 31, 23, 59, 59, 999);

            type = 'year';
            periodValue = value;
        } else {
            throw new Error('Invalid period type. Must be: week, month, or year');
        }

        return {
            startDate,
            endDate,
            type,
            value: periodValue
        };
    }

    /**
     * Вспомогательный метод: группировка по товарам
     * @private
     */
    _groupByItem(expenses, total) {
        const grouped = {};

        expenses.forEach(expense => {
            expense.items.forEach(expenseItem => {
                const itemId = expenseItem.itemId;

                if (!grouped[itemId]) {
                    grouped[itemId] = {
                        id: itemId,
                        name: expenseItem.item.name,
                        total: 0,
                        count: 0,
                        amounts: [] // Для расчёта средней цены
                    };
                }

                const itemTotal = expenseItem.amount * expenseItem.quantity;
                grouped[itemId].total += itemTotal;
                grouped[itemId].count += expenseItem.quantity;

                // Сохраняем все цены для расчёта средней
                for (let i = 0; i < expenseItem.quantity; i++) {
                    grouped[itemId].amounts.push(expenseItem.amount);
                }
            });
        });

        // Преобразуем в массив, добавляем среднюю цену, сортируем
        const byItem = Object.values(grouped)
            .map(item => {
                const averagePrice = item.amounts.length > 0
                    ? parseFloat((item.amounts.reduce((sum, price) => sum + price, 0) / item.amounts.length).toFixed(2))
                    : 0;

                return {
                    id: item.id,
                    name: item.name,
                    total: item.total,
                    count: item.count,
                    averagePrice
                };
            })
            .sort((a, b) => b.total - a.total);

        return byItem;
    }
}

module.exports = new ExpenseService();
