'use strict';
const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// One row (id = 'main') holding the current Instagram access token, so a
// refreshed token survives restarts. env_hash records which IG_ACCESS_TOKEN
// env value it was seeded from: a newly pasted env token replaces the row.
const InstagramToken = sequelize.define('InstagramToken', {
  id: { type: DataTypes.STRING(20), primaryKey: true },
  access_token: { type: DataTypes.TEXT, allowNull: false },
  env_hash: { type: DataTypes.STRING(64), allowNull: true },
  expires_at: { type: DataTypes.DATE, allowNull: true },
  refreshed_at: { type: DataTypes.DATE, allowNull: true },
  last_error: { type: DataTypes.STRING(500), allowNull: true },
}, {
  tableName: 'instagram_tokens',
  underscored: true,
  timestamps: false,
});

module.exports = InstagramToken;
