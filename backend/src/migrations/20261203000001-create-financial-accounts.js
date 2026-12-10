'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('financial_accounts', {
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
      name: {
        type: Sequelize.STRING(100),
        allowNull: false
      },
      type: {
        type: Sequelize.ENUM(
          'checking',
          'savings',
          'digital_wallet',
          'cash',
          'investment',
          'other'
        ),
        allowNull: false
      },
      context: {
        type: Sequelize.ENUM('personal', 'business'),
        allowNull: false,
        defaultValue: 'personal'
      },
      institution: {
        type: Sequelize.STRING(100),
        allowNull: true
      },
      initial_balance: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false,
        defaultValue: 0
      },
      color: {
        type: Sequelize.STRING(20),
        allowNull: true
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      status: {
        type: Sequelize.ENUM('active', 'archived'),
        allowNull: false,
        defaultValue: 'active'
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('NOW()')
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('NOW()')
      }
    });

    // Índices individuais e compostos para isolamento e performance
    await queryInterface.addIndex('financial_accounts', ['user_id'], {
      name: 'idx_financial_accounts_user_id'
    });
    await queryInterface.addIndex('financial_accounts', ['context'], {
      name: 'idx_financial_accounts_context'
    });
    await queryInterface.addIndex('financial_accounts', ['status'], {
      name: 'idx_financial_accounts_status'
    });
    await queryInterface.addIndex('financial_accounts', ['user_id', 'context', 'status'], {
      name: 'idx_financial_accounts_user_context_status'
    });
    await queryInterface.addIndex('financial_accounts', ['user_id', 'context', 'type'], {
      name: 'idx_financial_accounts_user_context_type'
    });

    // Constraint de banco para impedir saldo inicial negativo
    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query(
        'ALTER TABLE "financial_accounts" ADD CONSTRAINT "chk_financial_accounts_initial_balance_non_negative" CHECK ("initial_balance" >= 0);'
      );
    }
  },

  async down(queryInterface) {
    await queryInterface.dropTable('financial_accounts');

    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_accounts_type";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_accounts_context";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_accounts_status";');
    }
  }
};
