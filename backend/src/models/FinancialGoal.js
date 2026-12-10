const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const GOAL_CONTEXTS = ['personal', 'business'];
const GOAL_STATUSES = ['active', 'completed', 'archived'];

const FinancialGoal = sequelize.define(
  'FinancialGoal',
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

    context: {
      type: DataTypes.ENUM(...GOAL_CONTEXTS),
      allowNull: false,
      defaultValue: 'personal'
    },

    name: {
      type: DataTypes.STRING(120),
      allowNull: false,
      validate: {
        notEmpty: { msg: 'O nome da meta é obrigatório.' },
        len: { args: [2, 120], msg: 'O nome da meta deve ter entre 2 e 120 caracteres.' }
      }
    },

    description: {
      type: DataTypes.STRING(255),
      allowNull: true
    },

    target_amount: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false
    },

    current_amount: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      defaultValue: 0
    },

    target_date: {
      type: DataTypes.DATEONLY,
      allowNull: true
    },

    color: {
      type: DataTypes.STRING(20),
      allowNull: true,
      defaultValue: '#2E9658'
    },

    status: {
      type: DataTypes.ENUM(...GOAL_STATUSES),
      allowNull: false,
      defaultValue: 'active'
    }
  },
  {
    tableName: 'financial_goals',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
);

FinancialGoal.prototype.toJSON = function toJSON() {
  const values = { ...this.get() };
  if (values.target_amount !== undefined && values.target_amount !== null) {
    values.target_amount = Number(values.target_amount);
  }
  if (values.current_amount !== undefined && values.current_amount !== null) {
    values.current_amount = Number(values.current_amount);
  }
  return values;
};

FinancialGoal.CONTEXTS = GOAL_CONTEXTS;
FinancialGoal.STATUSES = GOAL_STATUSES;

module.exports = FinancialGoal;
