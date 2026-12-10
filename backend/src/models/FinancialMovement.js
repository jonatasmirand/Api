const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const MOVEMENT_TYPES = ['income', 'expense'];
const MOVEMENT_CONTEXTS = ['personal', 'business'];
const MOVEMENT_ORIGINS = ['manual', 'open_finance'];
const MOVEMENT_STATUSES = ['paid', 'pending', 'canceled'];

const FinancialMovement = sequelize.define(
  'FinancialMovement',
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

    financial_account_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'financial_accounts',
        key: 'id'
      }
    },

    category_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'categories',
        key: 'id'
      }
    },

    context: {
      type: DataTypes.ENUM(...MOVEMENT_CONTEXTS),
      allowNull: false,
      defaultValue: 'personal'
    },

    type: {
      type: DataTypes.ENUM(...MOVEMENT_TYPES),
      allowNull: false
    },

    origin: {
      type: DataTypes.ENUM(...MOVEMENT_ORIGINS),
      allowNull: false,
      defaultValue: 'manual'
    },

    description: {
      type: DataTypes.STRING(150),
      allowNull: false,
      validate: {
        notEmpty: { msg: 'A descrição do lançamento é obrigatória.' },
        len: { args: [2, 150], msg: 'A descrição deve ter entre 2 e 150 caracteres.' }
      }
    },

    amount: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      validate: {
        isDecimal: { msg: 'O valor deve ser numérico.' },
        min: { args: [0.01], msg: 'O valor do lançamento deve ser maior que zero.' }
      },
      get() {
        const raw = this.getDataValue('amount');
        return raw === null || raw === undefined ? 0 : Number(raw);
      }
    },

    movement_date: {
      type: DataTypes.DATEONLY,
      allowNull: false
    },

    status: {
      type: DataTypes.ENUM(...MOVEMENT_STATUSES),
      allowNull: false,
      defaultValue: 'paid'
    },

    notes: {
      type: DataTypes.TEXT,
      allowNull: true
    },

    counterparty: {
      type: DataTypes.STRING(120),
      allowNull: true
    },

    paid_at: {
      type: DataTypes.DATE,
      allowNull: true
    },

    installment_group_id: {
      type: DataTypes.STRING(64),
      allowNull: true
    },

    installment_number: {
      type: DataTypes.INTEGER,
      allowNull: true
    },

    total_installments: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  },
  {
    tableName: 'financial_movements',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
);

FinancialMovement.prototype.toJSON = function () {
  const values = Object.assign({}, this.get());
  values.amount =
    values.amount === null || values.amount === undefined ? 0 : Number(values.amount);
  return values;
};

FinancialMovement.TYPES = MOVEMENT_TYPES;
FinancialMovement.CONTEXTS = MOVEMENT_CONTEXTS;
FinancialMovement.ORIGINS = MOVEMENT_ORIGINS;
FinancialMovement.STATUSES = MOVEMENT_STATUSES;

module.exports = FinancialMovement;
