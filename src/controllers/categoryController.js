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
            const { name, emoji } = req.body;

            if (!name) {
                return res.status(400).json({
                    success: false,
                    message: 'Category name is required'
                });
            }

            const result = await categoryService.createCategory(userId, { name, emoji });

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
                    message: error.message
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
            const { name, emoji } = req.body;

            const result = await categoryService.updateCategory(id, userId, { name, emoji });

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
