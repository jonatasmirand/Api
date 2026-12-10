const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const FINANCIAL_ACCOUNT_TYPES = [
  'checking',
  'savings',
  'digital_wallet',
  'cash',
  'investment',
  'other'
];

const FINANCIAL_ACCOUNT_CONTEXTS = ['personal', 'business'];

const FINANCIAL_ACCOUNT_STATUSES = ['active', 'archived'];

const FINANCIAL_ACCOUNT_ORIGINS = ['manual', 'open_finance'];

const FINANCIAL_ACCOUNT_PROVIDERS = ['pluggy'];

const FinancialAccount = sequelize.define(
  'FinancialAccount',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },

    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id'
      }
    },

    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: {
        notEmpty: {
          msg: 'O nome da conta é obrigatório.'
        },
        len: {
          args: [2, 100],
          msg: 'O nome da conta deve ter entre 2 e 100 caracteres.'
        }
      }
    },

    type: {
      type: DataTypes.ENUM(...FINANCIAL_ACCOUNT_TYPES),
      allowNull: false,
      validate: {
        isIn: {
          args: [FINANCIAL_ACCOUNT_TYPES],
          msg: 'Tipo de conta inválido.'
        }
      }
    },

    context: {
      type: DataTypes.ENUM(...FINANCIAL_ACCOUNT_CONTEXTS),
      allowNull: false,
      defaultValue: 'personal',
      validate: {
        isIn: {
          args: [FINANCIAL_ACCOUNT_CONTEXTS],
          msg: 'Contexto inválido. Utilize "personal" ou "business".'
        }
      }
    },

    institution: {
      type: DataTypes.STRING(100),
      allowNull: true,
      validate: {
        len: {
          args: [0, 100],
          msg: 'A instituição financeira deve ter no máximo 100 caracteres.'
        }
      }
    },

    initial_balance: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      defaultValue: 0,
      validate: {
        isDecimal: {
          msg: 'O saldo inicial deve ser um valor numérico válido.'
        },
        min: {
          args: [0],
          msg: 'O saldo inicial não pode ser negativo.'
        }
      },
      get() {
        const rawValue = this.getDataValue('initial_balance');
        return rawValue === null || rawValue === undefined ? 0 : Number(rawValue);
      }
    },

    color: {
      type: DataTypes.STRING(20),
      allowNull: true,
      validate: {
        len: {
          args: [0, 20],
          msg: 'A cor deve ter no máximo 20 caracteres.'
        }
      }
    },

    description: {
      type: DataTypes.TEXT,
      allowNull: true
    },

    status: {
      type: DataTypes.ENUM(...FINANCIAL_ACCOUNT_STATUSES),
      allowNull: false,
      defaultValue: 'active',
      validate: {
        isIn: {
          args: [FINANCIAL_ACCOUNT_STATUSES],
          msg: 'Status inválido. Utilize "active" ou "archived".'
        }
      }
    },

    origin: {
      type: DataTypes.ENUM(...FINANCIAL_ACCOUNT_ORIGINS),
      allowNull: false,
      defaultValue: 'manual',
      validate: {
        isIn: {
          args: [FINANCIAL_ACCOUNT_ORIGINS],
          msg: 'Origem inválida. Utilize "manual" ou "open_finance".'
        }
      }
    },

    provider: {
      type: DataTypes.ENUM(...FINANCIAL_ACCOUNT_PROVIDERS),
      allowNull: true
    },

    bank_connection_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'bank_connections',
        key: 'id'
      }
    },

    external_account_id: {
      type: DataTypes.STRING(120),
      allowNull: true
    },

    external_account_number: {
      type: DataTypes.STRING(60),
      allowNull: true
    },

    currency_code: {
      type: DataTypes.STRING(3),
      allowNull: false,
      defaultValue: 'BRL'
    },

    bank_balance: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: true,
      get() {
        const rawValue = this.getDataValue('bank_balance');
        return rawValue === null || rawValue === undefined ? null : Number(rawValue);
      }
    },

    balance_synced_at: {
      type: DataTypes.DATE,
      allowNull: true
    },

    external_metadata: {
      type: sequelize.getDialect() === 'postgres' ? DataTypes.JSONB : DataTypes.JSON,
      allowNull: true
    }
  },
  {
    tableName: 'financial_accounts',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      { fields: ['user_id'] },
      { fields: ['context'] },
      { fields: ['status'] },
      { fields: ['user_id', 'context', 'status'] },
      { fields: ['user_id', 'context', 'type'] }
    ]
  }
);

FinancialAccount.prototype.toJSON = function () {
  const values = Object.assign({}, this.get());
  values.initial_balance =
    values.initial_balance === null || values.initial_balance === undefined
      ? 0
      : Number(values.initial_balance);
  values.bank_balance =
    values.bank_balance === null || values.bank_balance === undefined
      ? null
      : Number(values.bank_balance);
  return values;
};

FinancialAccount.TYPES = FINANCIAL_ACCOUNT_TYPES;
FinancialAccount.CONTEXTS = FINANCIAL_ACCOUNT_CONTEXTS;
FinancialAccount.STATUSES = FINANCIAL_ACCOUNT_STATUSES;
FinancialAccount.ORIGINS = FINANCIAL_ACCOUNT_ORIGINS;
FinancialAccount.PROVIDERS = FINANCIAL_ACCOUNT_PROVIDERS;

module.exports = FinancialAccount;
