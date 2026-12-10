'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const dialect = queryInterface.sequelize.getDialect();

    await queryInterface.addColumn('financial_accounts', 'origin', {
      type: Sequelize.ENUM('manual', 'open_finance'),
      allowNull: false,
      defaultValue: 'manual'
    });

    await queryInterface.addColumn('financial_accounts', 'provider', {
      type: Sequelize.ENUM('pluggy'),
      allowNull: true
    });

    await queryInterface.addColumn('financial_accounts', 'bank_connection_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: 'bank_connections',
        key: 'id'
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL'
    });

    await queryInterface.addColumn('financial_accounts', 'external_account_id', {
      type: Sequelize.STRING(120),
      allowNull: true
    });

    await queryInterface.addColumn('financial_accounts', 'external_account_number', {
      type: Sequelize.STRING(60),
      allowNull: true
    });

    await queryInterface.addColumn('financial_accounts', 'currency_code', {
      type: Sequelize.STRING(3),
      allowNull: false,
      defaultValue: 'BRL'
    });

    await queryInterface.addColumn('financial_accounts', 'bank_balance', {
      type: Sequelize.DECIMAL(15, 2),
      allowNull: true
    });

    await queryInterface.addColumn('financial_accounts', 'balance_synced_at', {
      type: Sequelize.DATE,
      allowNull: true
    });

    await queryInterface.addColumn('financial_accounts', 'external_metadata', {
      type: dialect === 'postgres' ? Sequelize.JSONB : Sequelize.JSON,
      allowNull: true
    });

    await queryInterface.addIndex('financial_accounts', ['bank_connection_id'], {
      name: 'idx_financial_accounts_bank_connection_id'
    });

    await queryInterface.addIndex(
      'financial_accounts',
      ['user_id', 'context', 'origin', 'status'],
      {
        name: 'idx_financial_accounts_user_context_origin_status'
      }
    );

    if (dialect === 'postgres') {
      await queryInterface.sequelize.query(
        'CREATE UNIQUE INDEX "uq_financial_accounts_provider_external_account_id" ON "financial_accounts" ("provider", "external_account_id") WHERE "external_account_id" IS NOT NULL;'
      );
    } else {
      await queryInterface.addIndex('financial_accounts', ['provider', 'external_account_id'], {
        unique: true,
        name: 'uq_financial_accounts_provider_external_account_id'
      });
    }
  },

  async down(queryInterface) {
    const dialect = queryInterface.sequelize.getDialect();

    if (dialect === 'postgres') {
      await queryInterface.sequelize.query(
        'DROP INDEX IF EXISTS "uq_financial_accounts_provider_external_account_id";'
      );
    } else {
      await queryInterface.removeIndex(
        'financial_accounts',
        'uq_financial_accounts_provider_external_account_id'
      );
    }

    await queryInterface.removeIndex(
      'financial_accounts',
      'idx_financial_accounts_user_context_origin_status'
    );
    await queryInterface.removeIndex(
      'financial_accounts',
      'idx_financial_accounts_bank_connection_id'
    );

    await queryInterface.removeColumn('financial_accounts', 'external_metadata');
    await queryInterface.removeColumn('financial_accounts', 'balance_synced_at');
    await queryInterface.removeColumn('financial_accounts', 'bank_balance');
    await queryInterface.removeColumn('financial_accounts', 'currency_code');
    await queryInterface.removeColumn('financial_accounts', 'external_account_number');
    await queryInterface.removeColumn('financial_accounts', 'external_account_id');
    await queryInterface.removeColumn('financial_accounts', 'bank_connection_id');
    await queryInterface.removeColumn('financial_accounts', 'provider');
    await queryInterface.removeColumn('financial_accounts', 'origin');

    if (dialect === 'postgres') {
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_accounts_origin";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_accounts_provider";');
    }
  }
};
