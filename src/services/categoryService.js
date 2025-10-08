const prisma = require('../utils/database');

class CategoryService {
    async getAllCategories(userId) {
        try {
            const categories = await prisma.category.findMany({
                where: { userId },
                orderBy: { createdAt: 'desc' },
                include: {
                    _count: {
                        select: { items: true }
                    }
                }
            });

            return { success: true, categories };
        } catch (error) {
            console.error('Error getting categories:', error);
            throw error;
        }
    }

    async createCategory(userId, data) {
        try {
            const { name, emoji, itemIds } = data;

            if (!name || name.trim().length === 0) {
                throw new Error('Category name is required');
            }

            const trimmedName = name.trim();

            // Проверка дубликата имени
            const existingCategory = await prisma.category.findFirst({
                where: {
                    userId,
                    name: trimmedName
                }
            });

            if (existingCategory) {
                throw new Error('Category with this name already exists');
            }

            // Если есть itemIds, проверяем ownership
            if (itemIds && Array.isArray(itemIds) && itemIds.length > 0) {
                const items = await prisma.item.findMany({
                    where: {
                        id: { in: itemIds },
                        userId: userId
                    }
                });

                if (items.length !== itemIds.length) {
                    throw new Error('Some items do not belong to the user');
                }
            }

            // Используем транзакцию для атомарности
            const result = await prisma.$transaction(async (tx) => {
                // Создаём категорию
                const category = await tx.category.create({
                    data: {
                        name: trimmedName,
                        emoji: emoji || null,
                        userId
                    }
                });

                // Привязываем товары к категории
                if (itemIds && Array.isArray(itemIds) && itemIds.length > 0) {
                    await tx.item.updateMany({
                        where: { id: { in: itemIds } },
                        data: { categoryId: category.id }
                    });
                }

                return category;
            });

            return { success: true, category: result };
        } catch (error) {
            console.error('Error creating category:', error);
            throw error;
        }
    }

    async getCategoryById(categoryId, userId) {
        try {
            const category = await prisma.category.findFirst({
                where: {
                    id: categoryId,
                    userId
                },
                include: {
                    items: {
                        select: {
                            id: true,
                            name: true,
                            prices: true,
                            isFavorite: true
                        }
                    }
                }
            });

            if (!category) {
                throw new Error('Category not found');
            }

            // Парсим prices из JSON string в массив чисел
            const categoryWithParsedPrices = {
                ...category,
                items: category.items.map(item => ({
                    ...item,
                    prices: JSON.parse(item.prices)
                }))
            };

            return { success: true, category: categoryWithParsedPrices };
        } catch (error) {
            console.error('Error getting category:', error);
            throw error;
        }
    }

    async updateCategory(categoryId, userId, data) {
        try {
            const { name, emoji, itemIds } = data;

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

            // Подготовка данных для обновления
            const updateData = {};

            if (name !== undefined) {
                const trimmedName = name.trim();
                if (trimmedName.length === 0) {
                    throw new Error('Category name cannot be empty');
                }

                const existingCategory = await prisma.category.findFirst({
                    where: {
                        userId,
                        name: trimmedName,
                        NOT: {
                            id: categoryId
                        }
                    }
                });

                if (existingCategory) {
                    throw new Error('Category with this name already exists');
                }

                updateData.name = trimmedName;
            }

            if (emoji !== undefined) {
                updateData.emoji = emoji || null;
            }

            // Если есть itemIds, проверяем ownership
            if (itemIds !== undefined && Array.isArray(itemIds)) {
                if (itemIds.length > 0) {
                    const items = await prisma.item.findMany({
                        where: {
                            id: { in: itemIds },
                            userId: userId
                        }
                    });

                    if (items.length !== itemIds.length) {
                        throw new Error('Some items do not belong to the user');
                    }
                }
            }

            // Используем транзакцию для атомарности
            const result = await prisma.$transaction(async (tx) => {
                // Обновляем категорию
                const updatedCategory = await tx.category.update({
                    where: { id: categoryId },
                    data: updateData
                });

                // Если переданы itemIds, делаем полную перезапись связей
                if (itemIds !== undefined && Array.isArray(itemIds)) {
                    // 1. Отвязываем ВСЕ товары от категории
                    await tx.item.updateMany({
                        where: { categoryId: categoryId },
                        data: { categoryId: null }
                    });

                    // 2. Привязываем новые товары
                    if (itemIds.length > 0) {
                        await tx.item.updateMany({
                            where: { id: { in: itemIds } },
                            data: { categoryId: categoryId }
                        });
                    }
                }

                return updatedCategory;
            });

            return { success: true, category: result };
        } catch (error) {
            console.error('Error updating category:', error);
            throw error;
        }
    }

    async deleteCategory(categoryId, userId) {
        try {
            const category = await prisma.category.findFirst({
                where: {
                    id: categoryId,
                    userId
                }
            });

            if (!category) {
                throw new Error('Category not found');
            }

            await prisma.category.delete({
                where: { id: categoryId }
            });

            return { success: true, message: 'Category deleted successfully' };
        } catch (error) {
            console.error('Error deleting category:', error);
            throw error;
        }
    }
}

module.exports = new CategoryService();
