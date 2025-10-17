const express = require('express');
const router = express.Router();
const shoppingListController = require('../controllers/shoppingListController');
const { authenticateToken } = require('../middleware/authMiddleware');

// Основные операции со списками покупок
router.get('/', authenticateToken, shoppingListController.getAllShoppingLists);
router.post('/', authenticateToken, shoppingListController.createShoppingList);
router.get('/:id', authenticateToken, shoppingListController.getShoppingListById);
router.put('/:id', authenticateToken, shoppingListController.updateShoppingList);
router.delete('/:id', authenticateToken, shoppingListController.deleteShoppingList);

// Операции с товарами в списке покупок
router.post('/:id/items', authenticateToken, shoppingListController.addItemToShoppingList);
router.put('/:id/items/:itemId', authenticateToken, shoppingListController.updateShoppingListItem);
router.delete('/:id/items/:itemId', authenticateToken, shoppingListController.removeItemFromShoppingList);

// Завершение покупок (конвертация в Expense)
router.post('/:id/complete', authenticateToken, shoppingListController.completeShoppingList);

module.exports = router;