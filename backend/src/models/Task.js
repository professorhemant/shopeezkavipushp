const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// A job assigned to an employee. Delivered by the owner pressing "Send on WhatsApp"
// (a wa.me link); last_sent_at records when that was last done.
const Task = sequelize.define('Task', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  firm_id: { type: DataTypes.UUID },
  employee_id: { type: DataTypes.UUID, allowNull: false },
  title: { type: DataTypes.STRING(200), allowNull: false },
  description: { type: DataTypes.TEXT },
  due_date: { type: DataTypes.DATEONLY },
  due_time: { type: DataTypes.STRING(5) },                       // "HH:MM", optional
  priority: { type: DataTypes.ENUM('low', 'normal', 'high'), defaultValue: 'normal' },
  status: { type: DataTypes.ENUM('pending', 'done', 'cancelled'), defaultValue: 'pending' },
  completed_at: { type: DataTypes.DATE },
  last_sent_at: { type: DataTypes.DATE },
  created_by: { type: DataTypes.UUID },
}, { tableName: 'tasks' });

module.exports = Task;
