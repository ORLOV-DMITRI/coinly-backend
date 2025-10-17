const shoppingListService = require('../services/shoppingListService');

class ShoppingListController {
    async getAllShoppingLists(req, res) {
        try {
            const userId = req.user.userId;

            const result = await shoppingListService.getAllShoppingLists(userId);

            res.status(200).json({
                success: true,
                shoppingLists: result.shoppingLists
            });
        } catch (error) {
            console.error('Error in getAllShoppingLists:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to get shopping lists'
            });
        }
    }

    async createShoppingList(req, res) {
        try {
            const userId = req.user.userId;
            const { name, itemIds } = req.body;

            if (!name) {
                return res.status(400).json({
                    success: false,
                    message: 'Shopping list name is required'
                });
            }

            if (itemIds && !Array.isArray(itemIds)) {
                return res.status(400).json({
                    success: false,
                    message: 'Item IDs must be an array'
                });
            }

            const result = await shoppingListService.createShoppingList(userId, { name, itemIds });

            res.status(201).json({
                success: true,
                message: 'Shopping list created successfully',
                shoppingList: result.shoppingList
            });
        } catch (error) {
            console.error('Error in createShoppingList:', error);

            if (error.message === 'Active shopping list with this name already exists') {
                return res.status(400).json({
                    success: false,
                    message: 'Список покупок с таким именем уже существует'
                });
            }

            if (error.message === 'Some items not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Некоторые товары не найдены'
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to create shopping list'
            });
        }
    }

    async getShoppingListById(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await shoppingListService.getShoppingListById(id, userId);

            res.status(200).json({
                success: true,
                shoppingList: result.shoppingList
            });
        } catch (error) {
            console.error('Error in getShoppingListById:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to get shopping list'
            });
        }
    }

    async updateShoppingList(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;
            const { name } = req.body;

            const result = await shoppingListService.updateShoppingList(id, userId, { name });

            res.status(200).json({
                success: true,
                message: 'Shopping list updated successfully',
                shoppingList: result.shoppingList
            });
        } catch (error) {
            console.error('Error in updateShoppingList:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            if (error.message === 'Cannot modify completed or cancelled shopping list' ||
                error.message === 'Active shopping list with this name already exists' ||
                error.message === 'Shopping list name cannot be empty') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update shopping list'
            });
        }
    }

    async deleteShoppingList(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await shoppingListService.deleteShoppingList(id, userId);

            res.status(200).json({
                success: true,
                message: result.message
            });
        } catch (error) {
            console.error('Error in deleteShoppingList:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            if (error.message === 'Cannot delete completed shopping list') {
                return res.status(400).json({
                    success: false,
                    message: 'Нельзя удалить завершенный список покупок'
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to delete shopping list'
            });
        }
    }

    async addItemToShoppingList(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;
            const { itemId, plannedQuantity, plannedPrice } = req.body;

            if (!itemId) {
                return res.status(400).json({
                    success: false,
                    message: 'Item ID is required'
                });
            }

            const result = await shoppingListService.addItemToShoppingList(id, userId, {
                itemId,
                plannedQuantity,
                plannedPrice
            });

            res.status(201).json({
                success: true,
                message: 'Item added to shopping list successfully',
                shoppingListItem: result.shoppingListItem
            });
        } catch (error) {
            console.error('Error in addItemToShoppingList:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            if (error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Item not found'
                });
            }

            if (error.message === 'Cannot modify completed or cancelled shopping list' ||
                error.message === 'Item already added to shopping list' ||
                error.message === 'Planned quantity must be at least 1' ||
                error.message === 'Planned price must be positive') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to add item to shopping list'
            });
        }
    }

    async updateShoppingListItem(req, res) {
        try {
            const userId = req.user.userId;
            const { id, itemId } = req.params;
            const { plannedQuantity, actualQuantity, plannedPrice, actualPrice, isPurchased } = req.body;

            const result = await shoppingListService.updateShoppingListItem(id, itemId, userId, {
                plannedQuantity,
                actualQuantity,
                plannedPrice,
                actualPrice,
                isPurchased
            });

            res.status(200).json({
                success: true,
                message: 'Shopping list item updated successfully',
                shoppingListItem: result.shoppingListItem
            });
        } catch (error) {
            console.error('Error in updateShoppingListItem:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            if (error.message === 'Item not found in shopping list') {
                return res.status(404).json({
                    success: false,
                    message: 'Item not found in shopping list'
                });
            }

            if (error.message === 'Cannot modify completed or cancelled shopping list' ||
                error.message === 'Planned quantity must be at least 1' ||
                error.message === 'Actual quantity cannot be negative' ||
                error.message === 'Planned price must be positive' ||
                error.message === 'Actual price must be positive') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update shopping list item'
            });
        }
    }

    async removeItemFromShoppingList(req, res) {
        try {
            const userId = req.user.userId;
            const { id, itemId } = req.params;

            const result = await shoppingListService.removeItemFromShoppingList(id, itemId, userId);

            res.status(200).json({
                success: true,
                message: result.message
            });
        } catch (error) {
            console.error('Error in removeItemFromShoppingList:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            if (error.message === 'Item not found in shopping list') {
                return res.status(404).json({
                    success: false,
                    message: 'Item not found in shopping list'
                });
            }

            if (error.message === 'Cannot modify completed or cancelled shopping list') {
                return res.status(400).json({
                    success: false,
                    message: 'Нельзя изменить завершенный список покупок'
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to remove item from shopping list'
            });
        }
    }

    async completeShoppingList(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await shoppingListService.completeShoppingList(id, userId);

            res.status(200).json({
                success: true,
                message: result.message,
                expenseId: result.expenseId
            });
        } catch (error) {
            console.error('Error in completeShoppingList:', error);

            if (error.message === 'Shopping list not found') {
                return res.status(404).json({
                    success: false,
                    message: 'Shopping list not found'
                });
            }

            if (error.message === 'Shopping list is not active' ||
                error.message === 'No purchased items to create expense') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to complete shopping list'
            });
        }
    }
}

module.exports = new ShoppingListController();