const express = require('express');
const { authenticateToken } = require('../middlewares/auth');
const reportController = require('../controllers/reportController');
const { reportFilterValidator } = require('../validators/reportValidator');

const router = express.Router();

router.use(authenticateToken);

router.get('/overview', reportFilterValidator, (req, res, next) =>
  reportController.getOverview(req, res, next)
);

router.get('/export/csv', reportFilterValidator, (req, res, next) =>
  reportController.exportCsv(req, res, next)
);

module.exports = router;
