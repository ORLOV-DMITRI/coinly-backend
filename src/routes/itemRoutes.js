const express = require('express');
const router = express.Router();
const itemController = require('../controllers/itemController');
const { authenticateToken } = require('../middleware/authMiddleware');

router.get('/', authenticateToken, itemController.getAllItems);
router.post('/', authenticateToken, itemController.createItem);
router.get('/:id', authenticateToken, itemController.getItemById);
router.put('/:id', authenticateToken, itemController.updateItem);
router.delete('/:id', authenticateToken, itemController.deleteItem);

module.exports = router;
