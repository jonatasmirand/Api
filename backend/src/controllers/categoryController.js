const { categoryService } = require('../services/categoryService');
const { ServiceError } = require('../services/financialAccountService');

const handleError = (error, res, next) => {
  if (error instanceof ServiceError) {
    return res.status(error.statusCode).json({
      error: error.errorType,
      message: error.message
    });
  }
  return next(error);
};

class CategoryController {
  async list(req, res, next) {
    try {
      const result = await categoryService.listByUser(req.user.userId, req.query);
      return res.json({
        success: true,
        data: result.categories,
        pagination: result.pagination,
        summary: result.summary
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async create(req, res, next) {
    try {
      const category = await categoryService.create(req.user.userId, req.body);
      return res.status(201).json({
        success: true,
        message: 'Categoria criada com sucesso.',
        data: { category }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async seedDefaults(req, res, next) {
    try {
      const result = await categoryService.seedDefaults(req.user.userId, req.body.context);
      return res.status(201).json({
        success: true,
        message:
          result.created_count > 0
            ? `${result.created_count} categorias padrão criadas com sucesso.`
            : 'Todas as categorias padrão já existem neste contexto.',
        data: result
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async update(req, res, next) {
    try {
      const category = await categoryService.update(
        req.user.userId,
        req.params.id,
        req.body,
        req.query.context
      );
      return res.json({
        success: true,
        message: 'Categoria atualizada com sucesso.',
        data: { category }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async archive(req, res, next) {
    try {
      const category = await categoryService.archive(
        req.user.userId,
        req.params.id,
        req.query.context
      );
      return res.json({
        success: true,
        message: 'Categoria arquivada com sucesso.',
        data: { category }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }

  async restore(req, res, next) {
    try {
      const category = await categoryService.restore(
        req.user.userId,
        req.params.id,
        req.query.context
      );
      return res.json({
        success: true,
        message: 'Categoria restaurada com sucesso.',
        data: { category }
      });
    } catch (error) {
      return handleError(error, res, next);
    }
  }
}

module.exports = new CategoryController();
