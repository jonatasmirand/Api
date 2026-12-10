'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('financial_movements', 'counterparty', {
      type: Sequelize.STRING(120),
      allowNull: true
    });

    await queryInterface.addColumn('financial_movements', 'paid_at', {
      type: Sequelize.DATE,
      allowNull: true
    });

    // Preenche paid_at para lançamentos já pagos existentes
    await queryInterface.sequelize.query(
      `UPDATE "financial_movements" SET "paid_at" = "updated_at" WHERE "status" = 'paid' AND "paid_at" IS NULL;`
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('financial_movements', 'paid_at');
    await queryInterface.removeColumn('financial_movements', 'counterparty');
  }
};
