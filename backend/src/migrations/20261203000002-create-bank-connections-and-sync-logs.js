'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    // ==========================================
    // TABELA: bank_connections
    // ==========================================
    await queryInterface.createTable('bank_connections', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      id_code: {
        type: Sequelize.STRING(64),
        allowNull: false,
        unique: true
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
      provider: {
        type: Sequelize.ENUM('pluggy'),
        allowNull: false,
        defaultValue: 'pluggy'
      },
      external_item_id: {
        type: Sequelize.STRING(120),
        allowNull: false
      },
      institution_id: {
        type: Sequelize.STRING(80),
        allowNull: true
      },
      institution_name: {
        type: Sequelize.STRING(120),
        allowNull: false
      },
      institution_logo_url: {
        type: Sequelize.STRING(500),
        allowNull: true
      },
      status: {
        type: Sequelize.ENUM(
          'connecting',
          'connected',
          'syncing',
          'action_required',
          'reconnection_required',
          'consent_revoked',
          'error_temporary',
          'disconnected'
        ),
        allowNull: false,
        defaultValue: 'connecting'
      },
      provider_status: {
        type: Sequelize.STRING(60),
        allowNull: true
      },
      execution_status: {
        type: Sequelize.STRING(80),
        allowNull: true
      },
      consent_expires_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      last_synced_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      last_manual_sync_at: {
        type: Sequelize.DATE,
        allowNull: true
      },
      last_error_code: {
        type: Sequelize.STRING(80),
        allowNull: true
      },
      last_error_message: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      auto_sync_enabled: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      disconnected_at: {
        type: Sequelize.DATE,
        allowNull: true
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

    await queryInterface.addConstraint('bank_connections', {
      fields: ['provider', 'external_item_id'],
      type: 'unique',
      name: 'uq_bank_connections_provider_external_item_id'
    });

    await queryInterface.addIndex('bank_connections', ['user_id', 'context', 'status'], {
      name: 'idx_bank_connections_user_context_status'
    });
    await queryInterface.addIndex('bank_connections', ['external_item_id'], {
      name: 'idx_bank_connections_external_item_id'
    });
    await queryInterface.addIndex('bank_connections', ['consent_expires_at'], {
      name: 'idx_bank_connections_consent_expires_at'
    });

    // ==========================================
    // TABELA: bank_sync_logs
    // ==========================================
    await queryInterface.createTable('bank_sync_logs', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      bank_connection_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'bank_connections',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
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
      trigger_type: {
        type: Sequelize.ENUM('initial', 'webhook', 'manual', 'scheduled'),
        allowNull: false,
        defaultValue: 'initial'
      },
      status: {
        type: Sequelize.ENUM('running', 'success', 'partial_success', 'failed'),
        allowNull: false,
        defaultValue: 'running'
      },
      accounts_synced: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      transactions_created: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      transactions_updated: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      transactions_deleted: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      error_code: {
        type: Sequelize.STRING(80),
        allowNull: true
      },
      error_message: {
        type: Sequelize.TEXT,
        allowNull: true
      },
      started_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('NOW()')
      },
      finished_at: {
        type: Sequelize.DATE,
        allowNull: true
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

    await queryInterface.addIndex('bank_sync_logs', ['bank_connection_id', 'started_at'], {
      name: 'idx_bank_sync_logs_connection_started_at'
    });
    await queryInterface.addIndex('bank_sync_logs', ['user_id', 'status'], {
      name: 'idx_bank_sync_logs_user_status'
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('bank_sync_logs');
    await queryInterface.dropTable('bank_connections');

    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_bank_sync_logs_trigger_type";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_bank_sync_logs_status";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_bank_connections_context";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_bank_connections_provider";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_bank_connections_status";');
    }
  }
};
