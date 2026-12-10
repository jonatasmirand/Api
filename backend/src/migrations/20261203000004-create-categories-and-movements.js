'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const dialect = queryInterface.sequelize.getDialect();

    // ==========================================
    // TABELA: categories
    // ==========================================
    await queryInterface.createTable('categories', {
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
        type: Sequelize.STRING(80),
        allowNull: false
      },
      type: {
        type: Sequelize.ENUM('income', 'expense'),
        allowNull: false
      },
      color: {
        type: Sequelize.STRING(20),
        allowNull: true
      },
      description: {
        type: Sequelize.STRING(255),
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

    await queryInterface.addIndex('categories', ['user_id', 'context', 'type', 'status'], {
      name: 'idx_categories_user_context_type_status'
    });

    if (dialect === 'postgres') {
      await queryInterface.sequelize.query(
        'CREATE UNIQUE INDEX "uq_categories_user_context_type_name_lower" ON "categories" ("user_id", "context", "type", LOWER("name"));'
      );
    } else {
      await queryInterface.addIndex('categories', ['user_id', 'context', 'type', 'name'], {
        unique: true,
        name: 'uq_categories_user_context_type_name_lower'
      });
    }

    // ==========================================
    // TABELA: financial_movements
    // ==========================================
    await queryInterface.createTable('financial_movements', {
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
      financial_account_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'financial_accounts',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      category_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: 'categories',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      context: {
        type: Sequelize.ENUM('personal', 'business'),
        allowNull: false,
        defaultValue: 'personal'
      },
      type: {
        type: Sequelize.ENUM('income', 'expense'),
        allowNull: false
      },
      origin: {
        type: Sequelize.ENUM('manual', 'open_finance'),
        allowNull: false,
        defaultValue: 'manual'
      },
      description: {
        type: Sequelize.STRING(150),
        allowNull: false
      },
      amount: {
        type: Sequelize.DECIMAL(15, 2),
        allowNull: false
      },
      movement_date: {
        type: Sequelize.DATEONLY,
        allowNull: false
      },
      status: {
        type: Sequelize.ENUM('paid', 'pending', 'canceled'),
        allowNull: false,
        defaultValue: 'paid'
      },
      notes: {
        type: Sequelize.TEXT,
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

    await queryInterface.addIndex('financial_movements', ['user_id', 'context', 'movement_date'], {
      name: 'idx_financial_movements_user_context_date'
    });
    await queryInterface.addIndex('financial_movements', ['user_id', 'context', 'type', 'status'], {
      name: 'idx_financial_movements_user_context_type_status'
    });
    await queryInterface.addIndex('financial_movements', ['financial_account_id', 'movement_date'], {
      name: 'idx_financial_movements_account_date'
    });
    await queryInterface.addIndex('financial_movements', ['category_id'], {
      name: 'idx_financial_movements_category_id'
    });

    if (dialect === 'postgres') {
      await queryInterface.sequelize.query(
        'ALTER TABLE "financial_movements" ADD CONSTRAINT "chk_financial_movements_amount_positive" CHECK ("amount" > 0);'
      );
    }
  },

  async down(queryInterface) {
    const dialect = queryInterface.sequelize.getDialect();

    await queryInterface.dropTable('financial_movements');
    await queryInterface.dropTable('categories');

    if (dialect === 'postgres') {
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_movements_context";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_movements_type";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_movements_origin";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_financial_movements_status";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_categories_context";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_categories_type";');
      await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_categories_status";');
    }
  }
};
