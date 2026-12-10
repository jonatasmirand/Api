const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const dashboardController = require('../controllers/dashboardController');
const { dashboardSummaryValidator } = require('../validators/dashboardValidator');

const router = express.Router();

router.use(authenticateToken);

router.get('/summary', dashboardSummaryValidator, (req, res, next) =>
  dashboardController.getSummary(req, res, next)
);

module.exports = router;
