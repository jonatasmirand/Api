const { sequelize } = require('../config/database');

// Import models
const Plan = require('./Plan');
const User = require('./User');
const TokenBlocklist = require('./TokenBlocklist');
const BankConnection = require('./BankConnection');
const BankSyncLog = require('./BankSyncLog');
const FinancialAccount = require('./FinancialAccount');
const Category = require('./Category');
const FinancialMovement = require('./FinancialMovement');
const Budget = require('./Budget');
const FinancialGoal = require('./FinancialGoal');

// Define associations

// Plan ↔ User
Plan.hasMany(User, { foreignKey: 'plan_id', as: 'users' });
User.belongsTo(Plan, { foreignKey: 'plan_id', as: 'plan' });

// User ↔ FinancialAccount
User.hasMany(FinancialAccount, { foreignKey: 'user_id', as: 'financialAccounts' });
FinancialAccount.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// User ↔ BankConnection
User.hasMany(BankConnection, { foreignKey: 'user_id', as: 'bankConnections' });
BankConnection.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// BankConnection ↔ FinancialAccount
BankConnection.hasMany(FinancialAccount, { foreignKey: 'bank_connection_id', as: 'accounts' });
FinancialAccount.belongsTo(BankConnection, {
  foreignKey: 'bank_connection_id',
  as: 'bankConnection'
});

// BankConnection ↔ BankSyncLog
BankConnection.hasMany(BankSyncLog, { foreignKey: 'bank_connection_id', as: 'syncLogs' });
BankSyncLog.belongsTo(BankConnection, { foreignKey: 'bank_connection_id', as: 'bankConnection' });

// User ↔ BankSyncLog
User.hasMany(BankSyncLog, { foreignKey: 'user_id', as: 'bankSyncLogs' });
BankSyncLog.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// User ↔ Category
User.hasMany(Category, { foreignKey: 'user_id', as: 'categories' });
Category.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// User ↔ FinancialMovement
User.hasMany(FinancialMovement, { foreignKey: 'user_id', as: 'financialMovements' });
FinancialMovement.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// FinancialAccount ↔ FinancialMovement
FinancialAccount.hasMany(FinancialMovement, {
  foreignKey: 'financial_account_id',
  as: 'movements'
});
FinancialMovement.belongsTo(FinancialAccount, {
  foreignKey: 'financial_account_id',
  as: 'account'
});

// Category ↔ FinancialMovement
Category.hasMany(FinancialMovement, { foreignKey: 'category_id', as: 'movements' });
FinancialMovement.belongsTo(Category, { foreignKey: 'category_id', as: 'category' });

// User ↔ Budget
User.hasMany(Budget, { foreignKey: 'user_id', as: 'budgets' });
Budget.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Category ↔ Budget
Category.hasMany(Budget, { foreignKey: 'category_id', as: 'budgets' });
Budget.belongsTo(Category, { foreignKey: 'category_id', as: 'category' });

// User ↔ FinancialGoal
User.hasMany(FinancialGoal, { foreignKey: 'user_id', as: 'financialGoals' });
FinancialGoal.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

module.exports = {
  sequelize,
  Plan,
  User,
  TokenBlocklist,
  BankConnection,
  BankSyncLog,
  FinancialAccount,
  Category,
  FinancialMovement,
  Budget,
  FinancialGoal
};
