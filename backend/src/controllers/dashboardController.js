const { dashboardService } = require('../services/dashboardService');

class DashboardController {
  async getSummary(req, res, next) {
    try {
      const data = await dashboardService.getSummary(req.user.userId, {
        context: req.query.context,
        year: req.query.year,
        month: req.query.month
      });

      return res.json({ data });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new DashboardController();
