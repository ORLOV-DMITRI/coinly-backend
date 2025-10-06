const prisma = require('../utils/database');

class ItemService {
    async getAllItems(userId, filters = {}) {
        try {
            const { categoryId, search, isFavorite } = filters;
            const where = { userId };

            // Фильтр по категории
            if (categoryId !== undefined) {
                if (categoryId === 'null') {
                    where.categoryId = null;
                } else {
                    where.categoryId = categoryId;
                }
            }

            // Поиск по названию (case-insensitive, по вхождению)
            if (search) {
                where.name = {
                    contains: search,
                    mode: 'insensitive'
                };
            }

            // Фильтр по избранному
            if (isFavorite !== undefined) {
                where.isFavorite = isFavorite === 'true';
            }

            const items = await prisma.item.findMany({
                where,
                include: {
                    category: {
                        select: { id: true, name: true, emoji: true }
                    }
                },
                orderBy: [
                    { isFavorite: 'desc' },  // сначала избранное
                    { name: 'asc' }          // потом по алфавиту
                ]
            });

            // Парсим prices из JSON
            const itemsWithParsedPrices = items.map(item => ({
                ...item,
                prices: JSON.parse(item.prices)
            }));

            return { success: true, items: itemsWithParsedPrices };
        } catch (error) {
            console.error('Error getting items:', error);
            throw error;
        }
    }

    async createItem(userId, data) {
        try {
            const { name, prices, categoryId, isFavorite } = data;

            // Валидация name
            if (!name || name.trim().length === 0) {
                throw new Error('Item name is required');
            }

            const trimmedName = name.trim();

            // Валидация prices
            if (!prices || !Array.isArray(prices) || prices.length === 0) {
                throw new Error('At least one price is required');
            }

            // Проверка что все цены положительные числа
            const validPrices = prices.every(price => typeof price === 'number' && price > 0);
            if (!validPrices) {
                throw new Error('All prices must be positive numbers');
            }

            // Проверка дубликатов названия
            const existingItem = await prisma.item.findFirst({
                where: {
                    userId,
                    name: trimmedName
                }
            });

            if (existingItem) {
                throw new Error('Item with this name already exists');
            }

            // Проверка существования категории (если указана)
            if (categoryId) {
                const category = await prisma.category.findFirst({
                    where: {
                        id: categoryId,
                        userId
                    }
                });

                if (!category) {
                    throw new Error('Category not found');
                }
            }

            // Сортируем цены от меньшего к большему
            const sortedPrices = [...prices].sort((a, b) => a - b);

            // Создаём товар
            const item = await prisma.item.create({
                data: {
                    name: trimmedName,
                    prices: JSON.stringify(sortedPrices),
                    categoryId: categoryId || null,
                    isFavorite: isFavorite || false,
                    userId
                },
                include: {
                    category: {
                        select: { id: true, name: true, emoji: true }
                    }
                }
            });

            return {
                success: true,
                item: {
                    ...item,
                    prices: JSON.parse(item.prices)
                }
            };
        } catch (error) {
            console.error('Error creating item:', error);
            throw error;
        }
    }

    async getItemById(itemId, userId) {
        try {
            const item = await prisma.item.findFirst({
                where: {
                    id: itemId,
                    userId
                },
                include: {
                    category: {
                        select: { id: true, name: true, emoji: true }
                    }
                }
            });

            if (!item) {
                throw new Error('Item not found');
            }

            return {
                success: true,
                item: {
                    ...item,
                    prices: JSON.parse(item.prices)
                }
            };
        } catch (error) {
            console.error('Error getting item:', error);
            throw error;
        }
    }

    async updateItem(itemId, userId, data) {
        try {
            const { name, prices, categoryId, isFavorite } = data;

            // Проверка прав доступа
            const item = await prisma.item.findFirst({
                where: {
                    id: itemId,
                    userId
                }
            });

            if (!item) {
                throw new Error('Item not found');
            }

            const updateData = {};

            // Обновление name
            if (name !== undefined) {
                const trimmedName = name.trim();
                if (trimmedName.length === 0) {
                    throw new Error('Item name cannot be empty');
                }

                // Проверка дубликатов (кроме самого товара)
                const existingItem = await prisma.item.findFirst({
                    where: {
                        userId,
                        name: trimmedName,
                        NOT: {
                            id: itemId
                        }
                    }
                });

                if (existingItem) {
                    throw new Error('Item with this name already exists');
                }

                updateData.name = trimmedName;
            }

            // Обновление prices
            if (prices !== undefined) {
                if (!Array.isArray(prices) || prices.length === 0) {
                    throw new Error('At least one price is required');
                }

                const validPrices = prices.every(price => typeof price === 'number' && price > 0);
                if (!validPrices) {
                    throw new Error('All prices must be positive numbers');
                }

                // Сортируем цены от меньшего к большему
                const sortedPrices = [...prices].sort((a, b) => a - b);
                updateData.prices = JSON.stringify(sortedPrices);
            }

            // Обновление categoryId
            if (categoryId !== undefined) {
                if (categoryId) {
                    // Проверка существования категории
                    const category = await prisma.category.findFirst({
                        where: {
                            id: categoryId,
                            userId
                        }
                    });

                    if (!category) {
                        throw new Error('Category not found');
                    }
                }
                updateData.categoryId = categoryId || null;
            }

            // Обновление isFavorite
            if (isFavorite !== undefined) {
                updateData.isFavorite = isFavorite;
            }

            const updatedItem = await prisma.item.update({
                where: { id: itemId },
                data: updateData,
                include: {
                    category: {
                        select: { id: true, name: true, emoji: true }
                    }
                }
            });

            return {
                success: true,
                item: {
                    ...updatedItem,
                    prices: JSON.parse(updatedItem.prices)
                }
            };
        } catch (error) {
            console.error('Error updating item:', error);
            throw error;
        }
    }

    async deleteItem(itemId, userId) {
        try {
            const item = await prisma.item.findFirst({
                where: {
                    id: itemId,
                    userId
                }
            });

            if (!item) {
                throw new Error('Item not found');
            }

            await prisma.item.delete({
                where: { id: itemId }
            });

            return { success: true, message: 'Item deleted successfully' };
        } catch (error) {
            console.error('Error deleting item:', error);
            throw error;
        }
    }
}

module.exports = new ItemService();
