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
            const { name, emoji } = data;

            if (!name || name.trim().length === 0) {
                throw new Error('Category name is required');
            }

            const trimmedName = name.trim();

            const existingCategory = await prisma.category.findFirst({
                where: {
                    userId,
                    name: trimmedName
                }
            });

            if (existingCategory) {
                throw new Error('Category with this name already exists');
            }

            const category = await prisma.category.create({
                data: {
                    name: trimmedName,
                    emoji: emoji || null,
                    userId
                }
            });

            return { success: true, category };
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
                    _count: {
                        select: { items: true }
                    }
                }
            });

            if (!category) {
                throw new Error('Category not found');
            }

            return { success: true, category };
        } catch (error) {
            console.error('Error getting category:', error);
            throw error;
        }
    }

    async updateCategory(categoryId, userId, data) {
        try {
            const { name, emoji } = data;

            const category = await prisma.category.findFirst({
                where: {
                    id: categoryId,
                    userId
                }
            });

            if (!category) {
                throw new Error('Category not found');
            }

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

            const updatedCategory = await prisma.category.update({
                where: { id: categoryId },
                data: updateData
            });

            return { success: true, category: updatedCategory };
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
