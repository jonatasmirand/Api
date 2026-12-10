const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const SYNC_TRIGGER_TYPES = ['initial', 'webhook', 'manual', 'scheduled'];
const SYNC_STATUSES = ['running', 'success', 'partial_success', 'failed'];

const BankSyncLog = sequelize.define(
  'BankSyncLog',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },

    bank_connection_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'bank_connections',
        key: 'id'
      }
    },

    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id'
      }
    },

    trigger_type: {
      type: DataTypes.ENUM(...SYNC_TRIGGER_TYPES),
      allowNull: false,
      defaultValue: 'initial'
    },

    status: {
      type: DataTypes.ENUM(...SYNC_STATUSES),
      allowNull: false,
      defaultValue: 'running'
    },

    accounts_synced: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },

    transactions_created: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },

    transactions_updated: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },

    transactions_deleted: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },

    error_code: {
      type: DataTypes.STRING(80),
      allowNull: true
    },

    error_message: {
      type: DataTypes.TEXT,
      allowNull: true
    },

    started_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW
    },

    finished_at: {
      type: DataTypes.DATE,
      allowNull: true
    }
  },
  {
    tableName: 'bank_sync_logs',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  }
);

BankSyncLog.TRIGGER_TYPES = SYNC_TRIGGER_TYPES;
BankSyncLog.STATUSES = SYNC_STATUSES;

module.exports = BankSyncLog;
