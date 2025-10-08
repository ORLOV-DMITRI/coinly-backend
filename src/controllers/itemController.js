const itemService = require('../services/itemService');

class ItemController {
    async getAllItems(req, res) {
        try {
            const userId = req.user.userId;
            const { categoryId, search, isFavorite } = req.query;

            const result = await itemService.getAllItems(userId, { categoryId, search, isFavorite });

            res.status(200).json({
                success: true,
                items: result.items
            });
        } catch (error) {
            console.error('Error in getAllItems:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to get items'
            });
        }
    }

    async createItem(req, res) {
        try {
            const userId = req.user.userId;
            const { name, prices, categoryId, isFavorite } = req.body;

            if (!name) {
                return res.status(400).json({
                    success: false,
                    message: 'Item name is required'
                });
            }

            if (!prices || !Array.isArray(prices)) {
                return res.status(400).json({
                    success: false,
                    message: 'Prices must be an array'
                });
            }

            const result = await itemService.createItem(userId, { name, prices, categoryId, isFavorite });

            res.status(201).json({
                success: true,
                message: 'Item created successfully',
                item: result.item
            });
        } catch (error) {
            console.error('Error in createItem:', error);

            if (error.message === 'Item with this name already exists') {
                return res.status(400).json({
                    success: false,
                    message: 'Товар с таким именем уже существует'
                });
            }

            if (error.message === 'At least one price is required' ||
                error.message === 'All prices must be positive numbers') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Category not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to create item'
            });
        }
    }

    async getItemById(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await itemService.getItemById(id, userId);

            res.status(200).json({
                success: true,
                item: result.item
            });
        } catch (error) {
            console.error('Error in getItemById:', error);

            if (error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to get item'
            });
        }
    }

    async updateItem(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;
            const { name, prices, categoryId, isFavorite } = req.body;

            const result = await itemService.updateItem(id, userId, { name, prices, categoryId, isFavorite });

            res.status(200).json({
                success: true,
                message: 'Item updated successfully',
                item: result.item
            });
        } catch (error) {
            console.error('Error in updateItem:', error);

            if (error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Item with this name already exists' ||
                error.message === 'Item name cannot be empty' ||
                error.message === 'At least one price is required' ||
                error.message === 'All prices must be positive numbers') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Category not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update item'
            });
        }
    }

    async deleteItem(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await itemService.deleteItem(id, userId);

            res.status(200).json({
                success: true,
                message: result.message
            });
        } catch (error) {
            console.error('Error in deleteItem:', error);

            if (error.message === 'Item not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to delete item'
            });
        }
    }
}

module.exports = new ItemController();
