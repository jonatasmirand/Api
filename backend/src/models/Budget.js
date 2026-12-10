const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const BUDGET_CONTEXTS = ['personal', 'business'];

const Budget = sequelize.define(
  'Budget',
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
      type: DataTypes.ENUM(...BUDGET_CONTEXTS),
      allowNull: false,
      defaultValue: 'personal'
    },

    category_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'categories',
        key: 'id'
      }
    },

    year: {
      type: DataTypes.INTEGER,
      allowNull: false
    },

    month: {
      type: DataTypes.INTEGER,
      allowNull: false
    },

    planned_amount: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false
    },

    notes: {
      type: DataTypes.STRING(255),
      allowNull: true
    }
  },
  {
    tableName: 'budgets',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
);

Budget.prototype.toJSON = function toJSON() {
  const values = { ...this.get() };
  if (values.planned_amount !== undefined && values.planned_amount !== null) {
    values.planned_amount = Number(values.planned_amount);
  }
  return values;
};

Budget.CONTEXTS = BUDGET_CONTEXTS;

module.exports = Budget;
