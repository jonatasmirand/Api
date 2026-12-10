const { reportService } = require('../services/reportService');

class ReportController {
  async getOverview(req, res, next) {
    try {
      const data = await reportService.getOverview(req.user.userId, {
        context: req.query.context,
        dateFrom: req.query.dateFrom,
        dateTo: req.query.dateTo,
        financialAccountId: req.query.financialAccountId,
        status: req.query.status
      });

      return res.json({ data });
    } catch (error) {
      return next(error);
    }
  }

  async exportCsv(req, res, next) {
    try {
      const { filename, csvContent } = await reportService.exportCsv(req.user.userId, {
        context: req.query.context,
        dateFrom: req.query.dateFrom,
        dateTo: req.query.dateTo,
        financialAccountId: req.query.financialAccountId,
        status: req.query.status
      });

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(csvContent);
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new ReportController();
