'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('budgets', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      context: {
        type: Sequelize.ENUM('personal', 'business'),
        allowNull: false,
        defaultValue: 'personal'
      },
      category_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'categories',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      year: {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      month: {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      planned_amount: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false
      },
      notes: {
        type: Sequelize.STRING(255),
        allowNull: true
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      }
    });

    await queryInterface.addIndex('budgets', ['user_id', 'context', 'category_id', 'year', 'month'], {
      unique: true,
      name: 'budgets_user_context_category_period_unique'
    });

    await queryInterface.addIndex('budgets', ['user_id', 'context', 'year', 'month'], {
      name: 'budgets_user_context_period_idx'
    });

    await queryInterface.createTable('financial_goals', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      user_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      context: {
        type: Sequelize.ENUM('personal', 'business'),
        allowNull: false,
        defaultValue: 'personal'
      },
      name: {
        type: Sequelize.STRING(120),
        allowNull: false
      },
      description: {
        type: Sequelize.STRING(255),
        allowNull: true
      },
      target_amount: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false
      },
      current_amount: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0
      },
      target_date: {
        type: Sequelize.DATEONLY,
        allowNull: true
      },
      color: {
        type: Sequelize.STRING(20),
        allowNull: true,
        defaultValue: '#2E9658'
      },
      status: {
        type: Sequelize.ENUM('active', 'completed', 'archived'),
        allowNull: false,
        defaultValue: 'active'
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      }
    });

    await queryInterface.addIndex('financial_goals', ['user_id', 'context', 'status'], {
      name: 'financial_goals_user_context_status_idx'
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('financial_goals');
    await queryInterface.dropTable('budgets');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_budgets_context";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_goals_context";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_goals_status";');
  }
};
