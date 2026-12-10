const { Op, fn, col, where: sqlWhere } = require('sequelize');
const { Category, FinancialMovement, sequelize } = require('../models');
const { ServiceError } = require('./financialAccountService');

const DEFAULT_CATEGORIES = {
  personal: [
    { name: 'Salário', type: 'income', color: '#2E9658', description: 'Remuneração mensal e pró-labore' },
    { name: 'Freelance / Extras', type: 'income', color: '#1F6B43', description: 'Rendas extras e trabalhos pontuais' },
    { name: 'Rendimentos', type: 'income', color: '#0D9488', description: 'Juros, dividendos e aplicações' },
    { name: 'Alimentação', type: 'expense', color: '#EA580C', description: 'Mercado, restaurantes e delivery' },
    { name: 'Moradia', type: 'expense', color: '#2563EB', description: 'Aluguel, condomínio, energia e água' },
    { name: 'Transporte', type: 'expense', color: '#7C3AED', description: 'Combustível, transporte público e apps' },
    { name: 'Saúde', type: 'expense', color: '#DC2626', description: 'Farmácia, consultas e plano de saúde' },
    { name: 'Educação', type: 'expense', color: '#0284C7', description: 'Cursos, livros e mensalidades' },
    { name: 'Lazer', type: 'expense', color: '#D97706', description: 'Entretenimento, viagens e assinaturas' }
  ],
  business: [
    { name: 'Vendas de Produtos', type: 'income', color: '#2E9658', description: 'Receita direta de vendas' },
    { name: 'Prestação de Serviços', type: 'income', color: '#1F6B43', description: 'Honorários, contratos e projetos' },
    { name: 'Rendimentos Financeiros', type: 'income', color: '#0D9488', description: 'Aplicações de caixa da empresa' },
    { name: 'Fornecedores', type: 'expense', color: '#EA580C', description: 'Compra de insumos e mercadorias' },
    { name: 'Folha de Pagamento', type: 'expense', color: '#2563EB', description: 'Salários, encargos e benefícios' },
    { name: 'Impostos e Taxas', type: 'expense', color: '#DC2626', description: 'DAS, ISS, IRPJ e obrigações fiscais' },
    { name: 'Infraestrutura e TI', type: 'expense', color: '#7C3AED', description: 'Servidores, softwares e internet' },
    { name: 'Marketing e Vendas', type: 'expense', color: '#D97706', description: 'Anúncios, campanhas e comissões' },
    { name: 'Despesas Administrativas', type: 'expense', color: '#475569', description: 'Escritório, contabilidade e tarifas' }
  ]
};

const getLikeOperator = () => (sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like);

class CategoryService {
  async findOwnedCategory(userId, categoryId, context) {
    const where = { id: categoryId, user_id: userId };
    if (context) {
      where.context = context;
    }

    const category = await Category.findOne({ where });
    if (!category) {
      throw new ServiceError('Categoria não encontrada.', 404, 'Not found');
    }
    return category;
  }

  async ensureUniqueName(userId, context, type, name, excludeId = null) {
    const trimmed = name.trim().toLowerCase();
    const where = {
      user_id: userId,
      context,
      type,
      [Op.and]: [sqlWhere(fn('LOWER', col('name')), trimmed)]
    };

    if (excludeId) {
      where.id = { [Op.ne]: excludeId };
    }

    const existing = await Category.findOne({ where });
    if (existing) {
      throw new ServiceError(
        `Já existe uma categoria "${name.trim()}" deste tipo no contexto selecionado.`,
        409,
        'Duplicate category'
      );
    }
  }

  async listByUser(userId, filters = {}) {
    const { context, type, status, search, page = 1, limit = 50 } = filters;

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
    const offset = (parsedPage - 1) * parsedLimit;

    const baseScopeWhere = { user_id: userId };
    if (context) baseScopeWhere.context = context;

    const where = { ...baseScopeWhere };
    if (type) where.type = type;
    if (status) where.status = status;
    if (search && search.trim()) {
      const likeOp = getLikeOperator();
      const term = `%${search.trim()}%`;
      where[Op.or] = [{ name: { [likeOp]: term } }, { description: { [likeOp]: term } }];
    }

    const [{ count, rows }, summaryRows] = await Promise.all([
      Category.findAndCountAll({
        where,
        limit: parsedLimit,
        offset,
        order: [
          ['status', 'ASC'],
          ['type', 'ASC'],
          ['name', 'ASC']
        ]
      }),
      Category.findAll({
        where: baseScopeWhere,
        attributes: ['type', 'status', [fn('COUNT', col('id')), 'count']],
        group: ['type', 'status'],
        raw: true
      })
    ]);

    let activeCount = 0;
    let archivedCount = 0;
    let incomeCount = 0;
    let expenseCount = 0;

    for (const row of summaryRows) {
      const n = Number(row.count || 0);
      if (row.status === 'active') {
        activeCount += n;
        if (row.type === 'income') incomeCount += n;
        if (row.type === 'expense') expenseCount += n;
      } else if (row.status === 'archived') {
        archivedCount += n;
      }
    }

    return {
      categories: rows.map((c) => c.toJSON()),
      pagination: {
        total: count,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.max(1, Math.ceil(count / parsedLimit))
      },
      summary: {
        active_count: activeCount,
        archived_count: archivedCount,
        income_count: incomeCount,
        expense_count: expenseCount,
        total_count: activeCount + archivedCount
      }
    };
  }

  async create(userId, payload) {
    const trimmedName = payload.name.trim();
    await this.ensureUniqueName(userId, payload.context, payload.type, trimmedName);

    const defaultColor = payload.type === 'income' ? '#2E9658' : '#DC2626';
    const category = await Category.create({
      user_id: userId,
      context: payload.context,
      name: trimmedName,
      type: payload.type,
      color: payload.color ? payload.color.trim() : defaultColor,
      description: payload.description ? payload.description.trim() : null,
      status: 'active'
    });

    return category.toJSON();
  }

  async seedDefaults(userId, context) {
    const templates = DEFAULT_CATEGORIES[context] || [];
    const created = [];

    for (const item of templates) {
      const existing = await Category.findOne({
        where: {
          user_id: userId,
          context,
          type: item.type,
          [Op.and]: [sqlWhere(fn('LOWER', col('name')), item.name.toLowerCase())]
        }
      });

      if (!existing) {
        const cat = await Category.create({
          user_id: userId,
          context,
          name: item.name,
          type: item.type,
          color: item.color,
          description: item.description,
          status: 'active'
        });
        created.push(cat.toJSON());
      }
    }

    return {
      created_count: created.length,
      categories: created
    };
  }

  async update(userId, categoryId, payload, context) {
    const category = await this.findOwnedCategory(userId, categoryId, context);

    if (payload.context !== undefined && payload.context !== category.context) {
      throw new ServiceError(
        'Não é permitido alterar o contexto de uma categoria já cadastrada.',
        400,
        'Context change not allowed'
      );
    }

    if (category.status === 'archived') {
      throw new ServiceError(
        'Restaure a categoria antes de editar suas informações.',
        400,
        'Category archived'
      );
    }

    const nextType = payload.type || category.type;
    const nextName = payload.name ? payload.name.trim() : category.name;

    if (payload.type && payload.type !== category.type) {
      const linkedMovements = await FinancialMovement.count({
        where: { category_id: category.id, user_id: userId }
      });
      if (linkedMovements > 0) {
        throw new ServiceError(
          'Não é possível alterar o tipo de uma categoria que já possui lançamentos vinculados.',
          400,
          'Category in use'
        );
      }
    }

    if (nextName.toLowerCase() !== category.name.toLowerCase() || nextType !== category.type) {
      await this.ensureUniqueName(userId, category.context, nextType, nextName, category.id);
    }

    const updateData = {};
    if (payload.name !== undefined) updateData.name = nextName;
    if (payload.type !== undefined) updateData.type = nextType;
    if (payload.color !== undefined) updateData.color = payload.color ? payload.color.trim() : null;
    if (payload.description !== undefined) {
      updateData.description = payload.description ? payload.description.trim() : null;
    }

    await category.update(updateData);
    await category.reload();
    return category.toJSON();
  }

  async archive(userId, categoryId, context) {
    const category = await this.findOwnedCategory(userId, categoryId, context);
    if (category.status === 'archived') {
      throw new ServiceError('Esta categoria já está arquivada.', 400, 'Already archived');
    }
    await category.update({ status: 'archived' });
    await category.reload();
    return category.toJSON();
  }

  async restore(userId, categoryId, context) {
    const category = await this.findOwnedCategory(userId, categoryId, context);
    if (category.status === 'active') {
      throw new ServiceError('Esta categoria já está ativa.', 400, 'Already active');
    }
    await category.update({ status: 'active' });
    await category.reload();
    return category.toJSON();
  }
}

module.exports = {
  categoryService: new CategoryService()
};
