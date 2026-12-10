const { DataTypes } = require('sequelize');
const { v4: uuidv4 } = require('uuid');
const { sequelize } = require('../config/database');

const BANK_CONNECTION_PROVIDERS = ['pluggy'];
const BANK_CONNECTION_CONTEXTS = ['personal', 'business'];
const BANK_CONNECTION_STATUSES = [
  'connecting',
  'connected',
  'syncing',
  'action_required',
  'reconnection_required',
  'consent_revoked',
  'error_temporary',
  'disconnected'
];

const BankConnection = sequelize.define(
  'BankConnection',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },

    id_code: {
      type: DataTypes.STRING(64),
      allowNull: false,
      unique: true,
      defaultValue: () => uuidv4()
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
      type: DataTypes.ENUM(...BANK_CONNECTION_CONTEXTS),
      allowNull: false,
      defaultValue: 'personal'
    },

    provider: {
      type: DataTypes.ENUM(...BANK_CONNECTION_PROVIDERS),
      allowNull: false,
      defaultValue: 'pluggy'
    },

    external_item_id: {
      type: DataTypes.STRING(120),
      allowNull: false
    },

    institution_id: {
      type: DataTypes.STRING(80),
      allowNull: true
    },

    institution_name: {
      type: DataTypes.STRING(120),
      allowNull: false
    },

    institution_logo_url: {
      type: DataTypes.STRING(500),
      allowNull: true
    },

    status: {
      type: DataTypes.ENUM(...BANK_CONNECTION_STATUSES),
      allowNull: false,
      defaultValue: 'connecting'
    },

    provider_status: {
      type: DataTypes.STRING(60),
      allowNull: true
    },

    execution_status: {
      type: DataTypes.STRING(80),
      allowNull: true
    },

    consent_expires_at: {
      type: DataTypes.DATE,
      allowNull: true
    },

    last_synced_at: {
      type: DataTypes.DATE,
      allowNull: true
    },

    last_manual_sync_at: {
      type: DataTypes.DATE,
      allowNull: true
    },

    last_error_code: {
      type: DataTypes.STRING(80),
      allowNull: true
    },

    last_error_message: {
      type: DataTypes.TEXT,
      allowNull: true
    },

    auto_sync_enabled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },

    disconnected_at: {
      type: DataTypes.DATE,
      allowNull: true
    }
  },
  {
    tableName: 'bank_connections',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    hooks: {
      beforeCreate: (conn) => {
        if (!conn.id_code) {
          conn.id_code = uuidv4();
        }
      }
    }
  }
);

BankConnection.PROVIDERS = BANK_CONNECTION_PROVIDERS;
BankConnection.CONTEXTS = BANK_CONNECTION_CONTEXTS;
BankConnection.STATUSES = BANK_CONNECTION_STATUSES;

module.exports = BankConnection;
