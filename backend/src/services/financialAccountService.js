const { Op, fn, col, literal } = require('sequelize');
const { BankConnection, FinancialAccount, FinancialMovement, sequelize } = require('../models');

class ServiceError extends Error {
  constructor(message, statusCode = 400, errorType = 'Bad Request') {
    super(message);
    this.statusCode = statusCode;
    this.errorType = errorType;
  }
}

const getLikeOperator = () => {
  return sequelize.getDialect() === 'postgres' ? Op.iLike : Op.like;
};

const roundMonetary = (value) => {
  return Math.round(Number(value) * 100) / 100;
};

class FinancialAccountService {
  async listByUser(userId, filters = {}) {
    const {
      context,
      type,
      status,
      origin,
      search,
      page = 1,
      limit = 20
    } = filters;

    const parsedPage = Math.max(1, parseInt(page, 10) || 1);
    const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (parsedPage - 1) * parsedLimit;

    const baseScopeWhere = { user_id: userId };
    if (context) {
      baseScopeWhere.context = context;
    }

    const where = { ...baseScopeWhere };
    if (type) {
      where.type = type;
    }
    if (status) {
      where.status = status;
    }
    if (origin) {
      where.origin = origin;
    }
    if (search && search.trim()) {
      const likeOp = getLikeOperator();
      const term = `%${search.trim()}%`;
      where[Op.or] = [
        { name: { [likeOp]: term } },
        { institution: { [likeOp]: term } }
      ];
    }

    const [{ count, rows }, summaryRows] = await Promise.all([
      FinancialAccount.findAndCountAll({
        where,
        limit: parsedLimit,
        offset,
        include: [
          {
            model: BankConnection,
            as: 'bankConnection',
            attributes: ['id', 'id_code', 'institution_name', 'institution_logo_url', 'status', 'last_synced_at']
          }
        ],
        order: [
          ['status', 'ASC'],
          ['created_at', 'DESC']
        ]
      }),
      FinancialAccount.findAll({
        where: baseScopeWhere,
        attributes: [
          'status',
          'origin',
          [fn('COUNT', col('id')), 'count'],
          [fn('COALESCE', fn('SUM', col('initial_balance')), 0), 'total_initial_balance'],
          [
            fn(
              'COALESCE',
              fn(
                'SUM',
                literal(
                  `CASE WHEN origin = 'open_finance' AND bank_balance IS NOT NULL THEN bank_balance ELSE initial_balance END`
                )
              ),
              0
            ),
            'total_effective_balance'
          ]
        ],
        group: ['status', 'origin'],
        raw: true
      })
    ]);

    let activeCount = 0;
    let archivedCount = 0;
    let manualCount = 0;
    let connectedCount = 0;
    let totalInitialBalance = 0;
    let totalBalance = 0;

    for (const row of summaryRows) {
      const rowCount = Number(row.count || 0);
      if (row.origin === 'open_finance') {
        connectedCount += rowCount;
      } else {
        manualCount += rowCount;
      }

      if (row.status === 'active') {
        activeCount += rowCount;
        totalInitialBalance = roundMonetary(
          totalInitialBalance + Number(row.total_initial_balance || 0)
        );
        totalBalance = roundMonetary(
          totalBalance + Number(row.total_effective_balance || 0)
        );
      } else if (row.status === 'archived') {
        archivedCount += rowCount;
      }
    }

    return {
      accounts: rows.map((account) => account.toJSON()),
      pagination: {
        total: count,
        page: parsedPage,
        limit: parsedLimit,
        pages: Math.max(1, Math.ceil(count / parsedLimit))
      },
      summary: {
        total_initial_balance: totalInitialBalance,
        total_balance: totalBalance,
        active_count: activeCount,
        archived_count: archivedCount,
        manual_count: manualCount,
        connected_count: connectedCount,
        total_count: activeCount + archivedCount
      }
    };
  }

  async findOwnedAccount(userId, accountId, context) {
    const where = {
      id: accountId,
      user_id: userId
    };

    if (context) {
      where.context = context;
    }

    const account = await FinancialAccount.findOne({
      where,
      include: [
        {
          model: BankConnection,
          as: 'bankConnection',
          attributes: ['id', 'id_code', 'institution_name', 'institution_logo_url', 'status', 'last_synced_at']
        }
      ]
    });
    if (!account) {
      throw new ServiceError('Conta financeira não encontrada.', 404, 'Not found');
    }

    return account;
  }

  async getById(userId, accountId, context) {
    const account = await this.findOwnedAccount(userId, accountId, context);
    return account.toJSON();
  }

  async create(userId, payload) {
    const initialBalance =
      payload.initial_balance === undefined ? 0 : roundMonetary(payload.initial_balance);

    const account = await FinancialAccount.create({
      user_id: userId,
      name: payload.name.trim(),
      type: payload.type,
      context: payload.context,
      institution: payload.institution ? payload.institution.trim() : null,
      initial_balance: initialBalance,
      color: payload.color ? payload.color.trim() : null,
      description: payload.description ? payload.description.trim() : null,
      status: 'active'
    });

    return account.toJSON();
  }

  async update(userId, accountId, payload, context) {
    const account = await this.findOwnedAccount(userId, accountId, context);

    if (payload.context !== undefined && payload.context !== account.context) {
      throw new ServiceError(
        'Não é permitido alterar o contexto de uma conta já cadastrada.',
        400,
        'Context change not allowed'
      );
    }

    if (account.status === 'archived') {
      throw new ServiceError(
        'Não é possível editar uma conta arquivada. Restaure-a antes de realizar alterações.',
        400,
        'Account archived'
      );
    }

    const updateData = {};
    if (payload.name !== undefined) {
      updateData.name = payload.name.trim();
    }
    if (payload.type !== undefined) {
      updateData.type = payload.type;
    }
    if (payload.institution !== undefined) {
      updateData.institution = payload.institution ? payload.institution.trim() : null;
    }
    if (payload.initial_balance !== undefined) {
      if (account.origin === 'open_finance') {
        throw new ServiceError(
          'O saldo bancário de contas conectadas via Open Finance é atualizado automaticamente pela instituição e não pode ser editado manualmente.',
          400,
          'Balance managed by Open Finance'
        );
      }

      const nextInitial = roundMonetary(payload.initial_balance);
      if (nextInitial !== Number(account.initial_balance)) {
        const movementsCount = await FinancialMovement.count({
          where: { financial_account_id: account.id, user_id: userId }
        });
        if (movementsCount > 0) {
          throw new ServiceError(
            'Não é permitido alterar o saldo inicial de uma conta que já possui movimentações financeiras registradas.',
            400,
            'Account has movements'
          );
        }
      }

      updateData.initial_balance = nextInitial;
    }
    if (payload.color !== undefined) {
      updateData.color = payload.color ? payload.color.trim() : null;
    }
    if (payload.description !== undefined) {
      updateData.description = payload.description ? payload.description.trim() : null;
    }

    await account.update(updateData);
    await account.reload();

    return account.toJSON();
  }

  async archive(userId, accountId, context) {
    const account = await this.findOwnedAccount(userId, accountId, context);

    if (account.status === 'archived') {
      throw new ServiceError('Esta conta já está arquivada.', 400, 'Already archived');
    }

    await account.update({ status: 'archived' });
    await account.reload();

    return account.toJSON();
  }

  async restore(userId, accountId, context) {
    const account = await this.findOwnedAccount(userId, accountId, context);

    if (account.status === 'active') {
      throw new ServiceError('Esta conta já está ativa.', 400, 'Already active');
    }

    await account.update({ status: 'active' });
    await account.reload();

    return account.toJSON();
  }
}

module.exports = {
  financialAccountService: new FinancialAccountService(),
  ServiceError
};
