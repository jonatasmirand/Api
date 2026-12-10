const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const CATEGORY_TYPES = ['income', 'expense'];
const CATEGORY_CONTEXTS = ['personal', 'business'];
const CATEGORY_STATUSES = ['active', 'archived'];

const Category = sequelize.define(
  'Category',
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
      type: DataTypes.ENUM(...CATEGORY_CONTEXTS),
      allowNull: false,
      defaultValue: 'personal'
    },

    name: {
      type: DataTypes.STRING(80),
      allowNull: false,
      validate: {
        notEmpty: { msg: 'O nome da categoria é obrigatório.' },
        len: { args: [2, 80], msg: 'O nome da categoria deve ter entre 2 e 80 caracteres.' }
      }
    },

    type: {
      type: DataTypes.ENUM(...CATEGORY_TYPES),
      allowNull: false
    },

    color: {
      type: DataTypes.STRING(20),
      allowNull: true
    },

    description: {
      type: DataTypes.STRING(255),
      allowNull: true
    },

    status: {
      type: DataTypes.ENUM(...CATEGORY_STATUSES),
      allowNull: false,
      defaultValue: 'active'
    }
  },
  {
    tableName: 'categories',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
);

Category.TYPES = CATEGORY_TYPES;
Category.CONTEXTS = CATEGORY_CONTEXTS;
Category.STATUSES = CATEGORY_STATUSES;

module.exports = Category;
