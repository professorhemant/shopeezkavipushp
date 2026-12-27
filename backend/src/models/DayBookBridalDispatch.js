const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const DayBookBridalDispatch = sequelize.define('DayBookBridalDispatch', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  slip_no: { type: DataTypes.STRING(50) },
  customer_name: { type: DataTypes.STRING(150) },
  amount: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  payment_mode: { type: DataTypes.ENUM('cash', 'online', 'card'), defaultValue: 'cash' },
  // Refundable deposit included in the amount. With a split payment only one row carries it.
  security_amount: { type: DataTypes.DECIMAL(12, 2) },
  return_date: { type: DataTypes.DATEONLY },
}, { tableName: 'daybook_bridal_dispatch' });

module.exports = DayBookBridalDispatch;
