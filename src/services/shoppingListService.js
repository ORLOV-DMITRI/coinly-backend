const prisma = require('../utils/database');

class ShoppingListService {
    async getAllShoppingLists(userId) {
        try {
            const shoppingLists = await prisma.shoppingList.findMany({
                where: { userId },
                include: {
                    items: {
                        include: {
                            item: {
                                select: { id: true, name: true }
                            }
                        }
                    }
                },
                orderBy: [
                    { status: 'asc' },      // активные сначала
                    { updatedAt: 'desc' }   // потом по дате обновления
                ]
            });

            // Добавляем статистику для каждого списка
            const listsWithStats = shoppingLists.map(list => {
                const totalItems = list.items.length;
                const purchasedItems = list.items.filter(item => item.isPurchased).length;
                const totalAmount = list.items
                    .filter(item => item.isPurchased && item.actualPrice)
                    .reduce((sum, item) => sum + (item.actualPrice * item.actualQuantity), 0);

                return {
                    id: list.id,
                    name: list.name,
                    status: list.status,
                    createdAt: list.createdAt,
                    updatedAt: list.updatedAt,
                    stats: {
                        totalItems,
                        purchasedItems,
                        totalAmount
                    }
                };
            });

            return { success: true, shoppingLists: listsWithStats };
        } catch (error) {
            console.error('Error getting shopping lists:', error);
            throw error;
        }
    }

    async createShoppingList(userId, data) {
        try {
            const { name, itemIds = [] } = data;

            // Валидация name
            if (!name || name.trim().length === 0) {
                throw new Error('Shopping list name is required');
            }

            const trimmedName = name.trim();

            // Проверка дубликатов названия для активных списков
            const existingList = await prisma.shoppingList.findFirst({
                where: {
                    userId,
                    name: trimmedName,
                    status: 'active'
                }
            });

            if (existingList) {
                throw new Error('Active shopping list with this name already exists');
            }

            // Проверка существования товаров (если указаны)
            if (itemIds.length > 0) {
                const items = await prisma.item.findMany({
                    where: {
                        id: { in: itemIds },
                        userId
                    }
                });

                if (items.length !== itemIds.length) {
                    throw new Error('Some items not found');
                }
            }

            // Создаём список в транзакции
            const result = await prisma.$transaction(async (tx) => {
                // Создаём список
                const shoppingList = await tx.shoppingList.create({
                    data: {
                        name: trimmedName,
                        userId
                    }
                });

                // Добавляем товары в список
                if (itemIds.length > 0) {
                    const shoppingListItems = await tx.shoppingListItem.createMany({
                        data: itemIds.map(itemId => ({
                            shoppingListId: shoppingList.id,
                            itemId
                        }))
                    });
                }

                // Возвращаем список с товарами
                return await tx.shoppingList.findUnique({
                    where: { id: shoppingList.id },
                    include: {
                        items: {
                            include: {
                                item: {
                                    select: { id: true, name: true, prices: true }
                                }
                            }
                        }
                    }
                });
            });

            return { success: true, shoppingList: result };
        } catch (error) {
            console.error('Error creating shopping list:', error);
            throw error;
        }
    }

    async getShoppingListById(listId, userId) {
        try {
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                },
                include: {
                    items: {
                        include: {
                            item: {
                                select: { id: true, name: true, prices: true, category: true }
                            }
                        },
                        orderBy: [
                            { isPurchased: 'asc' },  // не купленные сначала
                            { createdAt: 'asc' }     // потом по порядку добавления
                        ]
                    }
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            // Парсим цены товаров
            const listWithParsedPrices = {
                ...shoppingList,
                items: shoppingList.items.map(listItem => ({
                    ...listItem,
                    item: {
                        ...listItem.item,
                        prices: JSON.parse(listItem.item.prices)
                    }
                }))
            };

            return { success: true, shoppingList: listWithParsedPrices };
        } catch (error) {
            console.error('Error getting shopping list:', error);
            throw error;
        }
    }

    async updateShoppingList(listId, userId, data) {
        try {
            const { name } = data;

            // Проверка прав доступа
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            if (shoppingList.status !== 'active') {
                throw new Error('Cannot modify completed or cancelled shopping list');
            }

            const updateData = {};

            if (name !== undefined) {
                const trimmedName = name.trim();
                if (trimmedName.length === 0) {
                    throw new Error('Shopping list name cannot be empty');
                }

                // Проверка дубликатов (кроме самого списка)
                const existingList = await prisma.shoppingList.findFirst({
                    where: {
                        userId,
                        name: trimmedName,
                        status: 'active',
                        NOT: {
                            id: listId
                        }
                    }
                });

                if (existingList) {
                    throw new Error('Active shopping list with this name already exists');
                }

                updateData.name = trimmedName;
            }

            const updatedList = await prisma.shoppingList.update({
                where: { id: listId },
                data: updateData,
                include: {
                    items: {
                        include: {
                            item: {
                                select: { id: true, name: true, prices: true }
                            }
                        }
                    }
                }
            });

            return { success: true, shoppingList: updatedList };
        } catch (error) {
            console.error('Error updating shopping list:', error);
            throw error;
        }
    }

    async deleteShoppingList(listId, userId) {
        try {
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            if (shoppingList.status === 'completed') {
                throw new Error('Cannot delete completed shopping list');
            }

            await prisma.shoppingList.delete({
                where: { id: listId }
            });

            return { success: true, message: 'Shopping list deleted successfully' };
        } catch (error) {
            console.error('Error deleting shopping list:', error);
            throw error;
        }
    }

    async addItemToShoppingList(listId, userId, data) {
        try {
            const { itemId, plannedQuantity = 1, plannedPrice } = data;

            // Проверка прав доступа к списку
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            if (shoppingList.status !== 'active') {
                throw new Error('Cannot modify completed or cancelled shopping list');
            }

            // Проверка существования товара
            const item = await prisma.item.findFirst({
                where: {
                    id: itemId,
                    userId
                }
            });

            if (!item) {
                throw new Error('Item not found');
            }

            // Проверка что товар не добавлен уже в список
            const existingListItem = await prisma.shoppingListItem.findFirst({
                where: {
                    shoppingListId: listId,
                    itemId
                }
            });

            if (existingListItem) {
                throw new Error('Item already added to shopping list');
            }

            // Валидация количества
            if (plannedQuantity < 1) {
                throw new Error('Planned quantity must be at least 1');
            }

            // Валидация цены (если указана)
            if (plannedPrice !== undefined && plannedPrice <= 0) {
                throw new Error('Planned price must be positive');
            }

            const shoppingListItem = await prisma.shoppingListItem.create({
                data: {
                    shoppingListId: listId,
                    itemId,
                    plannedQuantity,
                    plannedPrice: plannedPrice || null
                },
                include: {
                    item: {
                        select: { id: true, name: true, prices: true }
                    }
                }
            });

            return {
                success: true,
                shoppingListItem: {
                    ...shoppingListItem,
                    item: {
                        ...shoppingListItem.item,
                        prices: JSON.parse(shoppingListItem.item.prices)
                    }
                }
            };
        } catch (error) {
            console.error('Error adding item to shopping list:', error);
            throw error;
        }
    }

    async updateShoppingListItem(listId, itemId, userId, data) {
        try {
            const { plannedQuantity, actualQuantity, plannedPrice, actualPrice, isPurchased } = data;

            // Проверка прав доступа к списку
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            if (shoppingList.status !== 'active') {
                throw new Error('Cannot modify completed or cancelled shopping list');
            }

            // Поиск товара в списке
            const shoppingListItem = await prisma.shoppingListItem.findFirst({
                where: {
                    shoppingListId: listId,
                    itemId
                }
            });

            if (!shoppingListItem) {
                throw new Error('Item not found in shopping list');
            }

            const updateData = {};

            // Обновление планируемого количества
            if (plannedQuantity !== undefined) {
                if (plannedQuantity < 1) {
                    throw new Error('Planned quantity must be at least 1');
                }
                updateData.plannedQuantity = plannedQuantity;
            }

            // Обновление фактического количества
            if (actualQuantity !== undefined) {
                if (actualQuantity < 0) {
                    throw new Error('Actual quantity cannot be negative');
                }
                updateData.actualQuantity = actualQuantity || null;
            }

            // Обновление планируемой цены
            if (plannedPrice !== undefined) {
                if (plannedPrice <= 0) {
                    throw new Error('Planned price must be positive');
                }
                updateData.plannedPrice = plannedPrice;
            }

            // Обновление фактической цены
            if (actualPrice !== undefined) {
                if (actualPrice <= 0) {
                    throw new Error('Actual price must be positive');
                }
                updateData.actualPrice = actualPrice;
            }

            // Обновление статуса покупки
            if (isPurchased !== undefined) {
                updateData.isPurchased = isPurchased;
            }

            const updatedItem = await prisma.shoppingListItem.update({
                where: { id: shoppingListItem.id },
                data: updateData,
                include: {
                    item: {
                        select: { id: true, name: true, prices: true }
                    }
                }
            });

            return {
                success: true,
                shoppingListItem: {
                    ...updatedItem,
                    item: {
                        ...updatedItem.item,
                        prices: JSON.parse(updatedItem.item.prices)
                    }
                }
            };
        } catch (error) {
            console.error('Error updating shopping list item:', error);
            throw error;
        }
    }

    async removeItemFromShoppingList(listId, itemId, userId) {
        try {
            // Проверка прав доступа к списку
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            if (shoppingList.status !== 'active') {
                throw new Error('Cannot modify completed or cancelled shopping list');
            }

            // Поиск товара в списке
            const shoppingListItem = await prisma.shoppingListItem.findFirst({
                where: {
                    shoppingListId: listId,
                    itemId
                }
            });

            if (!shoppingListItem) {
                throw new Error('Item not found in shopping list');
            }

            await prisma.shoppingListItem.delete({
                where: { id: shoppingListItem.id }
            });

            return { success: true, message: 'Item removed from shopping list successfully' };
        } catch (error) {
            console.error('Error removing item from shopping list:', error);
            throw error;
        }
    }

    async completeShoppingList(listId, userId) {
        try {
            // Проверка прав доступа к списку
            const shoppingList = await prisma.shoppingList.findFirst({
                where: {
                    id: listId,
                    userId
                },
                include: {
                    items: {
                        where: { isPurchased: true },
                        include: {
                            item: true
                        }
                    }
                }
            });

            if (!shoppingList) {
                throw new Error('Shopping list not found');
            }

            if (shoppingList.status !== 'active') {
                throw new Error('Shopping list is not active');
            }

            const purchasedItems = shoppingList.items.filter(item =>
                item.isPurchased && item.actualPrice && item.actualQuantity > 0
            );

            if (purchasedItems.length === 0) {
                throw new Error('No purchased items to create expense');
            }

            // Создаём расход в транзакции
            const result = await prisma.$transaction(async (tx) => {
                // Создаём основной Expense (для группировки по дате)
                const expense = await tx.expense.create({
                    data: {
                        date: new Date(),
                        userId
                    }
                });

                // Создаём ExpenseItem для каждого купленного товара
                const expenseItems = await Promise.all(
                    purchasedItems.map(async (listItem) => {
                        // Обновляем цены товара (добавляем новую цену если её нет)
                        const item = listItem.item;
                        const currentPrices = JSON.parse(item.prices);
                        const newPrice = listItem.actualPrice;

                        if (!currentPrices.includes(newPrice)) {
                            const updatedPrices = [...currentPrices, newPrice].sort((a, b) => a - b);
                            await tx.item.update({
                                where: { id: item.id },
                                data: { prices: JSON.stringify(updatedPrices) }
                            });
                        }

                        // Создаём ExpenseItem
                        return await tx.expenseItem.create({
                            data: {
                                expenseId: expense.id,
                                itemId: listItem.itemId,
                                amount: listItem.actualPrice,
                                quantity: listItem.actualQuantity
                            }
                        });
                    })
                );

                // Помечаем список как завершенный
                await tx.shoppingList.update({
                    where: { id: listId },
                    data: {
                        status: 'completed',
                        expenseId: expense.id
                    }
                });

                return { expense, expenseItems };
            });

            return {
                success: true,
                message: 'Shopping completed successfully',
                expenseId: result.expense.id
            };
        } catch (error) {
            console.error('Error completing shopping list:', error);
            throw error;
        }
    }
}

module.exports = new ShoppingListService();