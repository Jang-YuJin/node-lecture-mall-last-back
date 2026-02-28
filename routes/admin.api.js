const express = require('express');
const adminController = require('../controllers/admin.controller');
const authController = require('../controllers/auth.controller');
const router = express.Router();

router.get('/sellerApproval', adminController.getSellerUserList);
router.put('/sellerApproval/:id', authController.authenticate, authController.checkAdminPermission, adminController.updateSellerApproval);
router.put('/sellerAllApproval/', authController.authenticate, authController.checkAdminPermission, adminController.updateSellerAllApproval);

module.exports = router;