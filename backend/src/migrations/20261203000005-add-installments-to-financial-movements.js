'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('financial_movements', 'installment_group_id', {
      type: Sequelize.STRING(64),
      allowNull: true
    });

    await queryInterface.addColumn('financial_movements', 'installment_number', {
      type: Sequelize.INTEGER,
      allowNull: true
    });

    await queryInterface.addColumn('financial_movements', 'total_installments', {
      type: Sequelize.INTEGER,
      allowNull: true
    });

    await queryInterface.addIndex('financial_movements', ['user_id', 'installment_group_id'], {
      name: 'idx_financial_movements_user_installment_group'
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex(
      'financial_movements',
      'idx_financial_movements_user_installment_group'
    );
    await queryInterface.removeColumn('financial_movements', 'total_installments');
    await queryInterface.removeColumn('financial_movements', 'installment_number');
    await queryInterface.removeColumn('financial_movements', 'installment_group_id');
  }
};
