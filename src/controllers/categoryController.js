const categoryService = require('../services/categoryService');

class CategoryController {
    async getAllCategories(req, res) {
        try {
            const userId = req.user.userId;
            const result = await categoryService.getAllCategories(userId);

            res.status(200).json({
                success: true,
                categories: result.categories
            });
        } catch (error) {
            console.error('Error in getAllCategories:', error);
            res.status(500).json({
                success: false,
                message: 'Failed to get categories'
            });
        }
    }

    async createCategory(req, res) {
        try {
            const userId = req.user.userId;
            const { name, emoji, itemIds } = req.body;

            // Валидация name
            if (!name) {
                return res.status(400).json({
                    success: false,
                    message: 'Category name is required'
                });
            }

            // Валидация emoji (если передан)
            if (emoji !== undefined && emoji !== null && emoji.length > 2) {
                return res.status(400).json({
                    success: false,
                    message: 'Emoji must be max 2 characters'
                });
            }

            // Валидация itemIds (если переданы)
            if (itemIds !== undefined && !Array.isArray(itemIds)) {
                return res.status(400).json({
                    success: false,
                    message: 'itemIds must be an array'
                });
            }

            const result = await categoryService.createCategory(userId, { name, emoji, itemIds });

            res.status(201).json({
                success: true,
                message: 'Category created successfully',
                category: result.category
            });
        } catch (error) {
            console.error('Error in createCategory:', error);

            if (error.message === 'Category with this name already exists') {
                return res.status(400).json({
                    success: false,
                    message: 'Категория с таким названием уже существует'
                });
            }

            if (error.message === 'Some items do not belong to the user') {
                return res.status(400).json({
                    success: false,
                    message: 'Некоторые товары не принадлежат пользователю'
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to create category'
            });
        }
    }

    async getCategoryById(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await categoryService.getCategoryById(id, userId);

            res.status(200).json({
                success: true,
                category: result.category
            });
        } catch (error) {
            console.error('Error in getCategoryById:', error);

            if (error.message === 'Category not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to get category'
            });
        }
    }

    async updateCategory(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;
            const { name, emoji, itemIds } = req.body;

            // Валидация emoji (если передан)
            if (emoji !== undefined && emoji !== null && emoji.length > 2) {
                return res.status(400).json({
                    success: false,
                    message: 'Emoji must be max 2 characters'
                });
            }

            // Валидация itemIds (если переданы)
            if (itemIds !== undefined && !Array.isArray(itemIds)) {
                return res.status(400).json({
                    success: false,
                    message: 'itemIds must be an array'
                });
            }

            const result = await categoryService.updateCategory(id, userId, { name, emoji, itemIds });

            res.status(200).json({
                success: true,
                message: 'Category updated successfully',
                category: result.category
            });
        } catch (error) {
            console.error('Error in updateCategory:', error);

            if (error.message === 'Category not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Category with this name already exists' ||
                error.message === 'Category name cannot be empty') {
                return res.status(400).json({
                    success: false,
                    message: error.message
                });
            }

            if (error.message === 'Some items do not belong to the user') {
                return res.status(400).json({
                    success: false,
                    message: 'Некоторые товары не принадлежат пользователю'
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to update category'
            });
        }
    }

    async deleteCategory(req, res) {
        try {
            const userId = req.user.userId;
            const { id } = req.params;

            const result = await categoryService.deleteCategory(id, userId);

            res.status(200).json({
                success: true,
                message: result.message
            });
        } catch (error) {
            console.error('Error in deleteCategory:', error);

            if (error.message === 'Category not found') {
                return res.status(404).json({
                    success: false,
                    message: error.message
                });
            }

            res.status(500).json({
                success: false,
                message: 'Failed to delete category'
            });
        }
    }
}

module.exports = new CategoryController();
